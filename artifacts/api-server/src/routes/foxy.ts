import { Router, type IRouter } from "express";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const free = Number(process.env.FOXY_FREE_MONTHLY_LIMIT);
const pro = Number(process.env.FOXY_PRO_MONTHLY_LIMIT);
const enabled = process.env.FOXY_ACCOUNT_ENABLED === "true"
  && [free, pro].every(n => Number.isSafeInteger(n) && n > 0 && n <= 1_000_000);

router.use("/foxy", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!enabled) return res.sendStatus(404);
  return next();
}, rateLimit({ name: "foxy", windowMs: 60000, max: 60 }));

// Dashboard authentication uses the existing user session, never the MCP key.
router.get("/foxy/account", requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(`
    SELECT a.token_hash IS NOT NULL AND a.expires_at > now() AS active,
           CASE WHEN a.period = date_trunc('month', now() AT TIME ZONE 'UTC')::date
                THEN a.used ELSE 0 END AS used,
           u.plan = 'pro' AND (u.pro_expires_at IS NULL OR u.pro_expires_at > now()) AS pro
    FROM (SELECT $1::uuid AS id) AS me
    LEFT JOIN public.foxy_access a ON a.owner = me.id
    LEFT JOIN public.usage u ON u.owner = me.id`, [req.userId]);
  const row = rows[0];
  res.json({ active: row.active === true, used: row.used, limit: row.pro ? pro : free });
});

async function saveKey(owner: string, hash: string) {
  const result = await pool.query(`
    INSERT INTO public.foxy_access (owner, token_hash, expires_at)
    VALUES ($1, $2, now() + interval '30 days')
    ON CONFLICT (owner) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at
    RETURNING expires_at`, [owner, hash]);
  return result;
}

// Short-lived, single-instance pairing. Only a hash of the CLI-generated key reaches the API.
const pending = new Map<string, { hash: string; expires: number }>();
const pairingTtl = 300_000;
router.post("/foxy/pair", (req, res) => {
  const hash = req.body?.hash;
  if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) return res.sendStatus(400);
  const now = Date.now();
  for (const [code, pair] of pending) {
    if (pair.expires <= now) pending.delete(code);
  }
  if (pending.size >= 1024) return res.sendStatus(429);
  const code = randomBytes(6).toString("hex");
  if (pending.has(code)) return res.sendStatus(503);
  pending.set(code, { hash, expires: now + pairingTtl });
  return res.json({ code });
});

router.post("/foxy/approve", requireAuth, async (req: AuthedRequest, res) => {
  const code = req.body?.code;
  if (typeof code !== "string" || !/^[a-f0-9]{12}$/.test(code)) return res.sendStatus(400);
  const pair = pending.get(code);
  pending.delete(code);
  if (!pair || pair.expires <= Date.now()) return res.sendStatus(410);
  await saveKey(req.userId!, pair.hash);
  return res.sendStatus(204);
});

// One revocable credential per owner. Rotation preserves consumption.
router.post("/foxy/key", requireAuth, async (req: AuthedRequest, res) => {
  const token = "fx_" + randomBytes(32).toString("hex");
  const result = await saveKey(req.userId!, digest(token));
  res.status(201).json({ token, expiresAt: result.rows[0].expires_at });
});

router.delete("/foxy/key", requireAuth, async (req: AuthedRequest, res) => {
  await pool.query("UPDATE public.foxy_access SET token_hash = NULL WHERE owner = $1", [req.userId]);
  res.sendStatus(204);
});

router.post(["/foxy/status", "/foxy/consume"], async (req, res) => {
  const token = /^Bearer (fx_[a-f0-9]{64})$/.exec(req.get("authorization") || "")?.[1];
  if (!token) return res.sendStatus(401);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`
      SELECT a.owner, a.period = date_trunc('month', now() AT TIME ZONE 'UTC')::date AS current_period,
             a.used, u.plan = 'pro' AND (u.pro_expires_at IS NULL OR u.pro_expires_at > now()) AS pro
      FROM public.foxy_access a LEFT JOIN public.usage u ON u.owner = a.owner
      WHERE a.token_hash = $1 AND a.expires_at > now() FOR UPDATE OF a`, [digest(token)]);
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return res.sendStatus(401);
    }
    const limit = row.pro ? pro : free;
    let used = row.current_period ? row.used : 0;
    if (req.path.toLowerCase().replace(/\/$/, "") !== "/foxy/status") {
      const requestId = req.get("Idempotency-Key") ?? randomUUID();
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "invalid_request_id" });
      }
      const receipt = await client.query(`
        INSERT INTO public.foxy_requests (owner, period, request_id)
        VALUES ($1, date_trunc('month', now() AT TIME ZONE 'UTC')::date, $2)
        ON CONFLICT DO NOTHING RETURNING request_id`, [row.owner, requestId]);
      if (!receipt.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "already_admitted", used, limit });
      }
      if (used >= limit) {
        await client.query("ROLLBACK");
        return res.status(429).json({ error: "monthly_limit", used, limit });
      }
      used++;
      await client.query(`UPDATE public.foxy_access SET used = $2,
        period = date_trunc('month', now() AT TIME ZONE 'UTC')::date WHERE owner = $1`, [row.owner, used]);
    }
    await client.query("COMMIT");
    return res.json({ plan: row.pro ? "pro" : "free", used, limit });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

export default router;
