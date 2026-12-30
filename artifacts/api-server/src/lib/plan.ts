import { observe, CapacityError, type WebHold } from "../lib/vibeFlow";
import { pool } from "@workspace/db";

export const ADMIN_EMAIL = "nightowlclub72@gmail.com";
export const FREE_SCAN_LIMIT = 1;
export const PRO_SCAN_LIMIT = 10;
export const PRO_PROTECTED_SCAN_LIMIT = 5;
export const PRO_PUBLIC_SCAN_LIMIT = 5;
export const FREE_REPO_LIMIT = 1;
export const PRO_REPO_LIMIT = 5;
export const ADMIN_SCAN_LIMIT = 2147483647; // effectively unlimited for the private admin/testing account

type UsageRow = {
  email: string;
  plan: string;
  scans_used: number | null;
  scans_limit: number | null;
  protected_scans_used: number | null;
  public_scans_used: number | null;
  audit_scans_used: number | null;
  pro_expires_at: string | null;
  monthly_reset_at: string | null;
};

export type PlanSnapshot = {
  plan: "free" | "pro";
  unlimited: boolean;
  scansUsed: number;
  scansLimit: number;
  protectedScansUsed: number;
  protectedScansLimit: number;
  publicScansUsed: number;
  auditScansUsed: number;
  auditScansLimit: number;
  publicScansLimit: number;
  repoLimit: number;
  proExpiresAt: string | null;
  monthlyResetAt: string | null;
};

// The usage table predates the split quota model. Keep the migration self-healing so
// an existing production database gains the two counters without a manual SQL step.
let quotaSchemaReady: Promise<void> | null = null;
async function ensureQuotaSchema(): Promise<void> {
  if (!quotaSchemaReady) {
    quotaSchemaReady = (async () => {
      await pool.query(`ALTER TABLE public.usage ADD COLUMN IF NOT EXISTS protected_scans_used integer NOT NULL DEFAULT 0`);
      await pool.query(`ALTER TABLE public.usage ADD COLUMN IF NOT EXISTS public_scans_used integer NOT NULL DEFAULT 0`);
      // Preserve historical usage in the public-scan bucket on first migration.
      await pool.query(`UPDATE public.usage SET public_scans_used = GREATEST(COALESCE(public_scans_used, 0), COALESCE(monthly_scans_used, scans_used, 0)) WHERE COALESCE(monthly_scans_used, scans_used, 0) > 0 AND COALESCE(protected_scans_used, 0) = 0 AND COALESCE(public_scans_used, 0) = 0`);
    })().catch((error) => {
      quotaSchemaReady = null;
      throw error;
    });
  }
  await quotaSchemaReady;
}

function snapshotFromRow(row: UsageRow, now: Date): PlanSnapshot {
  const resetAt = row.monthly_reset_at ? new Date(row.monthly_reset_at) : null;
  const expired = row.plan === "pro" && row.pro_expires_at && new Date(row.pro_expires_at) <= now;
  const isAdmin = String(row.email).toLowerCase() === ADMIN_EMAIL;
  const shouldBePro = isAdmin || (row.plan === "pro" && !expired);
  const protectedUsed = Number(row.protected_scans_used ?? 0);
  const publicUsed = Number(row.public_scans_used ?? 0);
  const auditUsed = Number(row.audit_scans_used ?? 0);
  return {
    plan: shouldBePro ? "pro" : "free",
    unlimited: isAdmin,
    scansUsed: protectedUsed + publicUsed + auditUsed,
    scansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_SCAN_LIMIT : FREE_SCAN_LIMIT),
    protectedScansUsed: protectedUsed,
    protectedScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_PROTECTED_SCAN_LIMIT : FREE_SCAN_LIMIT),
    publicScansUsed: publicUsed,
    auditScansUsed: auditUsed,
    auditScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_SCAN_LIMIT : FREE_SCAN_LIMIT),
    publicScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_PUBLIC_SCAN_LIMIT : FREE_SCAN_LIMIT),
    repoLimit: shouldBePro ? PRO_REPO_LIMIT : FREE_REPO_LIMIT,
    proExpiresAt: isAdmin ? null : (expired ? null : row.pro_expires_at),
    monthlyResetAt: resetAt?.toISOString() ?? null,
  };
}

export async function ensurePlanForUser(userId: string): Promise<PlanSnapshot> {
  await ensureQuotaSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize initialization/monthly-reset decisions per user. Without this lock,
    // two concurrent requests can both observe an expired reset window and write
    // zeroed counters, losing a scan consumed by the other request.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);

    // Counter writers use a row lock, not the initialization advisory lock.
    // Read after taking that same lock so a snapshot cannot undo a concurrent charge.
    await client.query("select owner from public.usage where owner=$1 for update",[userId]);
    const result = await client.query(`
      SELECT u.email,
             COALESCE(g.plan, 'free') AS plan,
             COALESCE(g.scans_limit, 1) AS scans_limit,
             COALESCE(g.protected_scans_used, 0) AS protected_scans_used,
             COALESCE(g.public_scans_used, g.monthly_scans_used, g.scans_used, 0) AS public_scans_used,
             COALESCE(g.audit_scans_used, 0) AS audit_scans_used,
             g.pro_expires_at,
             g.monthly_reset_at
        FROM auth.users u
        LEFT JOIN public.usage g ON g.owner = u.id
       WHERE u.id = $1
       LIMIT 1`, [userId]);
    const row = result.rows[0] as UsageRow | undefined;
    if (!row) throw new Error("Account not found");

    const now = new Date();
    const resetAt = row.monthly_reset_at ? new Date(row.monthly_reset_at) : null;
    const expired = row.plan === "pro" && row.pro_expires_at && new Date(row.pro_expires_at) <= now;
    const needsReset = !resetAt || resetAt <= now;
    const isAdmin = String(row.email).toLowerCase() === ADMIN_EMAIL;
    const shouldBePro = isAdmin || (row.plan === "pro" && !expired);
    const nextPlan = shouldBePro ? "pro" : "free";
    const nextReset = needsReset ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) : resetAt!;
    const nextProtectedUsed = needsReset ? 0 : Number(row.protected_scans_used ?? 0);
    const nextPublicUsed = needsReset ? 0 : Number(row.public_scans_used ?? 0);
    const nextAuditUsed = needsReset ? 0 : Number(row.audit_scans_used ?? 0);
    const nextLimit = isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_SCAN_LIMIT : FREE_SCAN_LIMIT);
    const nextRepoLimit = shouldBePro ? PRO_REPO_LIMIT : FREE_REPO_LIMIT;
    const nextExpiry = isAdmin ? null : (expired ? null : row.pro_expires_at);

    await client.query(`
      INSERT INTO public.usage (owner, scans_used, scans_limit, plan, pro_expires_at, monthly_scans_used, monthly_scans_limit, monthly_reset_at, protected_scans_used, public_scans_used, audit_scans_used)
      VALUES ($1, $2, $3, $4, $5, $2, $3, $6, $7, $8, $9)
      ON CONFLICT (owner) DO UPDATE SET
        scans_used = EXCLUDED.scans_used,
        scans_limit = EXCLUDED.scans_limit,
        plan = EXCLUDED.plan,
        pro_expires_at = EXCLUDED.pro_expires_at,
        monthly_scans_used = EXCLUDED.monthly_scans_used,
        monthly_scans_limit = EXCLUDED.monthly_scans_limit,
        monthly_reset_at = EXCLUDED.monthly_reset_at,
        protected_scans_used = EXCLUDED.protected_scans_used,
        public_scans_used = EXCLUDED.public_scans_used,
        audit_scans_used = EXCLUDED.audit_scans_used`,
      [userId, nextProtectedUsed + nextPublicUsed + nextAuditUsed, nextLimit, nextPlan, nextExpiry, nextReset.toISOString(), nextProtectedUsed, nextPublicUsed, nextAuditUsed]);

    await client.query("COMMIT");
    return {
      plan: nextPlan,
      unlimited: isAdmin,
      scansUsed: nextProtectedUsed + nextPublicUsed + nextAuditUsed,
      scansLimit: nextLimit,
      protectedScansUsed: nextProtectedUsed,
      protectedScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_PROTECTED_SCAN_LIMIT : FREE_SCAN_LIMIT),
      publicScansUsed: nextPublicUsed,
      auditScansUsed: nextAuditUsed,
      auditScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_SCAN_LIMIT : FREE_SCAN_LIMIT),
      publicScansLimit: isAdmin ? ADMIN_SCAN_LIMIT : (shouldBePro ? PRO_PUBLIC_SCAN_LIMIT : FREE_SCAN_LIMIT),
      repoLimit: nextRepoLimit,
      proExpiresAt: nextExpiry,
      monthlyResetAt: nextReset.toISOString(),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function consumeBucket(userId: string, bucket: "protected" | "public" | "audit", hold?: WebHold): Promise<PlanSnapshot> {
  const snapshot = await ensurePlanForUser(userId);
  const isPro = snapshot.plan === "pro";
  const limit = snapshot.unlimited ? 2000000000 : (bucket === "protected" ? snapshot.protectedScansLimit : bucket === "public" ? snapshot.publicScansLimit : snapshot.auditScansLimit);
  const used = bucket === "protected" ? snapshot.protectedScansUsed : bucket === "public" ? snapshot.publicScansUsed : snapshot.auditScansUsed;
  if (!snapshot.unlimited && used >= limit) {
    const label = bucket === "protected" ? "protected repository scan" : bucket === "public" ? "public repository scan" : "audit scan";
    const error = new Error(`${label} limit reached (${limit}).`);
    Object.assign(error, { status: 429 });
    throw error;
  }

  const column = bucket === "protected" ? "protected_scans_used" : bucket === "public" ? "public_scans_used" : "audit_scans_used";
  // Keep the quota mutation compatible with all production PostgreSQL pool versions.
  // We intentionally avoid UPDATE ... RETURNING here because the deployed API previously
  // surfaced a parser error at RETURNING. The follow-up SELECT reads the exact counters
  // written by the guarded UPDATE.
  const client=hold ? await pool.connect() : null;
  const db=client??pool;
  try {
  if(client&&hold){
    if(hold.owner!==userId||hold.product!==bucket)throw new CapacityError(409,"Reservation mismatch.");
    await client.query("BEGIN");
    // Serialize settlement with the old counter. Never replay that counter for a spent hold.
    await client.query("select vf.prepare($1)",[userId]);
    const locked=await client.query("select state from vf.job where owner=$1 and request_id=$2 and product=$3 for update",[userId,hold.id,bucket]);
    if(locked.rows[0]?.state!=="held")throw new CapacityError(409,"Reservation no longer available.");
    const spent=await client.query("select vf.meter($1,$2,$3,'consume') state",[userId,hold.id,bucket]);
    if(spent.rows[0]?.state!=="spent")throw new CapacityError(409,"Reservation expired.");
  }
  const update = await db.query(`
    UPDATE public.usage
       SET ${column} = COALESCE(${column}, 0) + 1,
           scans_used = COALESCE(protected_scans_used, 0) + COALESCE(public_scans_used, 0) + COALESCE(audit_scans_used, 0) + 1,
           monthly_scans_used = COALESCE(protected_scans_used, 0) + COALESCE(public_scans_used, 0) + COALESCE(audit_scans_used, 0) + 1
     WHERE owner = $1
       AND COALESCE(${column}, 0) < $2
       AND ($3::boolean OR (COALESCE(protected_scans_used, 0) + COALESCE(public_scans_used, 0) + COALESCE(audit_scans_used, 0) < $4))`,
    [userId, limit, snapshot.unlimited, snapshot.scansLimit],
  );
  if (!update.rowCount) {
    const label = bucket === "protected" ? "Protected repository" : bucket === "public" ? "Public repository" : "Audit";
    const error = new Error(`${label} scan limit reached (${limit}).`);
    Object.assign(error, { status: 429 });
    throw error;
  }

  if(!hold) await observe(userId,bucket);
  const counterResult = await db.query(
    `SELECT protected_scans_used, public_scans_used, audit_scans_used
       FROM public.usage
      WHERE owner = $1
      LIMIT 1`,
    [userId],
  );
  const row = counterResult.rows[0] ?? {};
  const protectedUsed = Number(row.protected_scans_used ?? 0);
  const publicUsed = Number(row.public_scans_used ?? 0);
  const auditUsed = Number(row.audit_scans_used ?? 0);
  if(client)await client.query("COMMIT");
  return { ...snapshot, scansUsed: protectedUsed + publicUsed + auditUsed, protectedScansUsed: protectedUsed, publicScansUsed: publicUsed, auditScansUsed: auditUsed };
  }catch(error){
    if(client)await client.query("ROLLBACK");
    throw error;
  }finally{client?.release()}
}

export async function consumePublicScan(userId: string, hold?:WebHold): Promise<PlanSnapshot> {
  return consumeBucket(userId, "public",hold);
}

export async function consumeProtectedScan(userId: string, hold?:WebHold): Promise<PlanSnapshot> {
  return consumeBucket(userId, "protected",hold);
}

export async function consumeAuditScan(userId: string, hold?:WebHold): Promise<PlanSnapshot> {
  return consumeBucket(userId, "audit",hold);
}

// Backward-compatible name: the standalone URL scanner is the public bucket.
export async function consumeScan(userId: string): Promise<PlanSnapshot> {
  return consumePublicScan(userId);
}

export async function assertRepositoryCapacity(userId: string): Promise<PlanSnapshot> {
  const snapshot = await ensurePlanForUser(userId);
  const result = await pool.query(`SELECT count(*)::int AS count FROM public.protected_repositories WHERE owner = $1`, [userId]);
  if (!snapshot.unlimited && Number(result.rows[0]?.count ?? 0) >= snapshot.repoLimit) {
    const error = new Error(`Repository limit reached (${snapshot.repoLimit}).`);
    Object.assign(error, { status: 429 });
    throw error;
  }
  return snapshot;
}

export async function adminCheck(userId: string): Promise<boolean> {
  const result = await pool.query(`SELECT lower(email) = lower($2) AS allowed FROM auth.users WHERE id = $1`, [userId, ADMIN_EMAIL]);
  return Boolean(result.rows[0]?.allowed);
}
