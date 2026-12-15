import { rateLimit } from "../middlewares/rateLimit";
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
  // requireAuth has already validated this exact bearer token with Supabase.
  let aal;
  try {
    aal = JSON.parse(Buffer.from(req.userJwt!.split(".")[1], "base64url").toString()).aal;
  } catch { aal = null; }
  if (aal !== "aal2") return res.status(403).json({ error: "Admin MFA required" });
  next();
}

router.get("/admin/overview", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const [users, plans, scans, repos, events] = await Promise.all([
      pool.query(`SELECT count(*)::int AS count FROM auth.users`),
      pool.query(`SELECT count(*) FILTER (WHERE plan = 'pro' AND (pro_expires_at IS NULL OR pro_expires_at > now()))::int AS pro, count(*) FILTER (WHERE plan <> 'pro' OR (pro_expires_at IS NOT NULL AND pro_expires_at <= now()))::int AS free FROM public.usage`),
      pool.query(`SELECT COALESCE(sum(monthly_scans_used) FILTER (WHERE monthly_reset_at>now()),0)::bigint AS count FROM public.usage`),
      pool.query(`SELECT count(*)::int AS count FROM public.protected_repositories`),
      pool.query(`SELECT count(*)::int AS count FROM public.protection_events WHERE created_at >= now() - interval '30 days'`),
    ]);
    res.json({
      users: Number(users.rows[0]?.count ?? 0),
      proUsers: Number(plans.rows[0]?.pro ?? 0),
      freeUsers: Math.max(0, Number(users.rows[0]?.count ?? 0) - Number(plans.rows[0]?.pro ?? 0)),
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
             (a.token_hash IS NOT NULL AND a.expires_at>now()) AS foxy_connected,
             CASE WHEN a.period=date_trunc('month',now() AT TIME ZONE 'UTC')::date THEN a.used ELSE 0 END AS foxy_used,
             g.dodo_subscription_status, g.pro_source,
             (SELECT count(*)::int FROM public.protected_repositories r WHERE r.owner=u.id) AS repositories,
             CASE WHEN g.plan = 'pro' AND (g.pro_expires_at IS NULL OR g.pro_expires_at > now()) THEN 'pro' ELSE 'free' END AS plan,
             CASE WHEN g.monthly_reset_at<=now() THEN 0 ELSE COALESCE(g.monthly_scans_used, g.scans_used, 0)::int END AS scans_used,
             CASE WHEN g.pro_expires_at<=now() THEN 1 ELSE COALESCE(g.monthly_scans_limit, g.scans_limit, 1)::int END AS scans_limit,
             g.pro_expires_at
        FROM auth.users u
        LEFT JOIN public.usage g ON g.owner = u.id
        LEFT JOIN public.foxy_access a ON a.owner = u.id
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
  const [usage, billing, history, requests, jobs, intake] = await Promise.all([
    pool.query(`SELECT count(*) FILTER (WHERE token_hash IS NOT NULL AND expires_at > now())::int AS connected,
      COALESCE(sum(used) FILTER (WHERE period = date_trunc('month', now() AT TIME ZONE 'UTC')::date),0)::int AS requests
      FROM public.foxy_access`),
    pool.query(`SELECT count(*) FILTER (WHERE NOT processed)::int AS pending,
      count(*) FILTER (WHERE NOT processed AND attempts > 0)::int AS failed
      FROM public.dodo_webhook_events`),
    pool.query("SELECT id, actor, target, action, created_at FROM public.operator_events ORDER BY id DESC LIMIT 20"),
    pool.query(`SELECT id,owner,kind,state,created_at FROM public.support_requests
      WHERE state IN ('requested','reviewing') ORDER BY created_at LIMIT 50`),
    pool.query(`SELECT id,owner,kind,state,http_status,created_at,cancel_requested FROM public.hosted_jobs
      ORDER BY created_at DESC LIMIT 40`),
    pool.query("SELECT kind,paused FROM public.hosted_intake ORDER BY kind"),
  ]);
  res.json({ privacy: requests.rows, jobs: jobs.rows, intake: intake.rows, workers: workCapacity(), ...usage.rows[0], ...billing.rows[0], history: history.rows });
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
      INSERT INTO public.usage (owner, scans_used, scans_limit, plan, pro_expires_at, monthly_scans_used, monthly_scans_limit, monthly_reset_at, pro_source)
      VALUES ($1, 0, $2, 'pro', now() + ($3 * interval '1 day'), 0, $2, now() + interval '30 days', 'operator')
      ON CONFLICT (owner) DO UPDATE SET
        plan = 'pro', scans_limit = $2, monthly_scans_limit = $2,
        pro_source='operator', pro_expires_at = CASE WHEN usage.pro_expires_at IS NULL OR usage.pro_expires_at < now() THEN now() + ($3 * interval '1 day') ELSE usage.pro_expires_at + ($3 * interval '1 day') END
      WHERE (COALESCE(usage.pro_source,'') NOT LIKE 'dodo%' AND usage.dodo_subscription_id IS NULL) OR usage.plan <> 'pro' OR usage.pro_expires_at <= now()
      RETURNING plan, pro_expires_at, monthly_scans_used, monthly_scans_limit`, [userId, PRO_SCAN_LIMIT, days])
      : action === "revoke-foxy"
        ? await client.query("UPDATE public.foxy_access SET token_hash = NULL WHERE owner = $1 AND token_hash IS NOT NULL", [userId])
        : await client.query("UPDATE public.usage SET plan = 'free', scans_limit = 1, monthly_scans_limit = 1, pro_expires_at = now() WHERE owner = $1 AND plan='pro' AND COALESCE(pro_source,'') NOT LIKE 'dodo%' AND (dodo_subscription_id IS NULL OR pro_source='operator')", [userId]);
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No applicable record. Manage paid subscriptions through billing." });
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

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

router.get("/support/requests", requireAuth, async (req: AuthedRequest, res) => {
  const result = await pool.query(`SELECT id,kind,state,created_at,updated_at FROM public.support_requests
    WHERE owner=$1 AND ($2::text IS NULL OR kind=$2) ORDER BY updated_at DESC LIMIT 20`, [req.userId,typeof req.query.kind === "string" ? req.query.kind : null]);
  res.set("Cache-Control","no-store").json({ requests: result.rows });
});

router.post("/support/requests", requireAuth, rateLimit({ name: "privacy", windowMs: 60000, max: 10 }), async (req: AuthedRequest, res) => {
  const kind = req.body?.kind;
  if (kind !== "export" && kind !== "deletion") return res.sendStatus(400);
  const result = await pool.query(`INSERT INTO public.support_requests(owner,kind) VALUES ($1,$2)
    ON CONFLICT (owner,kind) WHERE state IN ('requested','reviewing')
    DO UPDATE SET kind = excluded.kind RETURNING id,kind,state,created_at`, [req.userId,kind]);
  return res.status(202).json(result.rows[0]);
});

router.post("/support/requests/:id/withdraw", requireAuth, async (req: AuthedRequest, res) => {
  if (!uuid.test(String(req.params.id))) return res.sendStatus(400);
  const result = await pool.query(`UPDATE public.support_requests SET state='withdrawn',updated_at=now()
    WHERE id=$1 AND owner=$2 AND state IN ('requested','reviewing')`, [req.params.id,req.userId]);
  return res.sendStatus(result.rowCount ? 204 : 404);
});

router.post("/admin/operations", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const { action, id, state, reason } = req.body ?? {};
  if (typeof reason !== "string" || reason.trim().length < 5 || reason.length > 200 || typeof id !== "string") {
    return res.status(400).json({ error: "Supply a reference and a reason of 5–200 characters." });
  }
  // A single SQL statement commits the state transition and audit entry together.
  let change: string;
  let label: string;
  if (action === "intake" && ["scans","protection","audit"].includes(id) && ["pause","resume"].includes(state)) {
    change = `UPDATE public.hosted_intake SET paused=($2='pause') WHERE kind=$1 AND paused<>($2='pause')
      RETURNING $3::uuid AS target`;
    label = state + " " + id;
  } else if (action === "cancel" && uuid.test(id) && state === "requested") {
    change = `UPDATE public.hosted_jobs SET cancel_requested=true WHERE id=$1 AND state='running'
      AND NOT cancel_requested AND $2::text='requested' RETURNING coalesce(owner,$3::uuid) AS target`;
    label = "cancel " + id;
  } else if (action === "request" && uuid.test(id) && ["reviewing","fulfilled","declined"].includes(state)) {
    change = `UPDATE public.support_requests SET state=$2,updated_at=now() WHERE id=$1
      AND ((state='requested' AND $2='reviewing') OR (state='reviewing' AND $2 IN ('fulfilled','declined')))
      RETURNING owner AS target`;
    label = state + " " + id;
  } else {
    return res.sendStatus(400);
  }
  const result = await pool.query(`WITH changed AS (${change})
    INSERT INTO public.operator_events(actor,target,action,reason)
    SELECT $3, target, $4, $5 FROM changed`, [id,state,req.userId,label,reason.trim()]);
  if (!result.rowCount) return res.status(409).json({ error: "State changed. Refresh the dashboard." });
  return res.json({ ok: true });
});

router.get("/admin/me", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try { res.json(await ensurePlanForUser(req.userId!)); }
  catch { res.status(500).json({ error: "Could not load admin plan" }); }
});

export default router;
