import { workCapacity } from "../lib/workCapacity";
import { Router } from "express";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { adminCheck, ensurePlanForUser, PRO_REPO_LIMIT, PRO_SCAN_LIMIT } from "../lib/plan";
import { pool } from "@workspace/db";

const router = Router();

async function requireAdmin(req: AuthedRequest, res: any, next: any) {
  res.set("Cache-Control", "no-store");
  if (!req.userId || !(await adminCheck(req.userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  if (process.env.ADMIN_REQUIRE_MFA === "true") {
    // requireAuth has already validated this exact bearer token with Supabase.
    let aal;
    try {
      aal = JSON.parse(Buffer.from(req.userJwt!.split(".")[1], "base64url").toString()).aal;
    } catch { aal = null; }
    if (aal !== "aal2") return res.status(403).json({ error: "Admin MFA required" });
  }
  next();
}

router.get("/admin/overview", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const [users, plans, scans, repos, events] = await Promise.all([
      pool.query(`SELECT count(*)::int AS count FROM auth.users`),
      pool.query(`SELECT count(*) FILTER (WHERE plan = 'pro' AND (pro_expires_at IS NULL OR pro_expires_at > now()))::int AS pro, count(*) FILTER (WHERE plan <> 'pro' OR (pro_expires_at IS NOT NULL AND pro_expires_at <= now()))::int AS free FROM public.usage`),
      pool.query(`SELECT COALESCE(sum(monthly_scans_used),0)::int AS count FROM public.usage`),
      pool.query(`SELECT count(*)::int AS count FROM public.protected_repositories`),
      pool.query(`SELECT count(*)::int AS count FROM public.protection_events WHERE created_at >= now() - interval '30 days'`),
    ]);
    res.json({
      users: Number(users.rows[0]?.count ?? 0),
      proUsers: Number(plans.rows[0]?.pro ?? 0),
      freeUsers: Number(plans.rows[0]?.free ?? 0),
      scans: Number(scans.rows[0]?.count ?? 0),
      protectedRepositories: Number(repos.rows[0]?.count ?? 0),
      events30d: Number(events.rows[0]?.count ?? 0),
      proLimits: { monthlyScans: PRO_SCAN_LIMIT, repositories: PRO_REPO_LIMIT },
    });
  } catch (error) {
    req.log.error({ err: error }, "Could not load admin overview");
    res.status(500).json({ error: "Could not load admin overview" });
  }
});

router.get("/admin/users", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 254) : "";
  try {
    const result = await pool.query(`
      SELECT u.id, u.email, u.created_at,
             CASE WHEN g.plan = 'pro' AND (g.pro_expires_at IS NULL OR g.pro_expires_at > now()) THEN 'pro' ELSE 'free' END AS plan,
             COALESCE(g.monthly_scans_used, g.scans_used, 0)::int AS scans_used,
             COALESCE(g.monthly_scans_limit, g.scans_limit, 1)::int AS scans_limit,
             g.pro_expires_at
        FROM auth.users u
        LEFT JOIN public.usage g ON g.owner = u.id
       WHERE ($1 = '' OR strpos(lower(u.email), lower($1)) > 0 OR u.id::text = $1)
       ORDER BY u.created_at DESC
       LIMIT 100`, [search]);
    res.json({ users: result.rows });
  } catch (error) {
    req.log.error({ err: error }, "Could not load admin users");
    res.status(500).json({ error: "Could not load users" });
  }
});

router.get("/admin/operations", requireAuth, requireAdmin, async (_req, res) => {
  const [usage, billing, history] = await Promise.all([
    pool.query(`SELECT count(*) FILTER (WHERE token_hash IS NOT NULL AND expires_at > now())::int AS connected,
      COALESCE(sum(used) FILTER (WHERE period = date_trunc('month', now() AT TIME ZONE 'UTC')::date),0)::int AS requests
      FROM public.foxy_access`),
    pool.query(`SELECT count(*) FILTER (WHERE NOT processed)::int AS pending,
      count(*) FILTER (WHERE NOT processed AND attempts > 0)::int AS failed
      FROM public.dodo_webhook_events`),
    pool.query("SELECT id, actor, target, action, created_at FROM public.operator_events ORDER BY id DESC LIMIT 20"),
  ]);
  res.json({ workers: workCapacity(), ...usage.rows[0], ...billing.rows[0], history: history.rows });
});

router.post("/admin/users/:userId/:action", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const { userId, action } = req.params;
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const days = req.body?.days ?? 30;
  if (!["pro", "revoke-pro", "revoke-foxy"].includes(String(action)) ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(String(userId)) ||
      reason.length < 5 || reason.length > 200 || !Number.isInteger(days) || days < 1 || days > 3650) {
    return res.status(400).json({ error: "Invalid action, duration or reason" });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = action === "pro"
      ? await client.query(`
      INSERT INTO public.usage (owner, scans_used, scans_limit, plan, pro_expires_at, monthly_scans_used, monthly_scans_limit, monthly_reset_at)
      VALUES ($1, 0, $2, 'pro', now() + ($3 * interval '1 day'), 0, $2, now() + interval '30 days')
      ON CONFLICT (owner) DO UPDATE SET
        plan = 'pro', scans_limit = $2, monthly_scans_limit = $2,
        pro_expires_at = CASE WHEN usage.pro_expires_at IS NULL OR usage.pro_expires_at < now() THEN now() + ($3 * interval '1 day') ELSE usage.pro_expires_at + ($3 * interval '1 day') END
      RETURNING plan, pro_expires_at, monthly_scans_used, monthly_scans_limit`, [userId, PRO_SCAN_LIMIT, days])
      : action === "revoke-foxy"
        ? await client.query("UPDATE public.foxy_access SET token_hash = NULL WHERE owner = $1 AND token_hash IS NOT NULL", [userId])
        : await client.query("UPDATE public.usage SET plan = 'free', scans_limit = 1, monthly_scans_limit = 1, pro_expires_at = now() WHERE owner = $1", [userId]);
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No applicable account record" });
    }
    await client.query("INSERT INTO public.operator_events (actor,target,action,reason) VALUES ($1,$2,$3,$4)",
      [req.userId, userId, action === "pro" ? "grant " + days + " days" : action, reason]);
    await client.query("COMMIT");
    return res.json({ ok: true, user: result.rows[0] });
  } catch {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Admin action failed" });
  } finally {
    client.release();
  }
});

router.get("/admin/me", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try { res.json(await ensurePlanForUser(req.userId!)); }
  catch { res.status(500).json({ error: "Could not load admin plan" }); }
});

export default router;
