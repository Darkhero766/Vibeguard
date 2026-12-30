import {flowEnabled,summary} from "../lib/vibeFlow";
import { Router } from "express";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { z } from "zod";
import { tractionSQL, customerSQL } from "../lib/adminAnalytics";
import { ADMIN_EMAIL, FREE_SCAN_LIMIT, adminCheck, ensurePlanForUser, PRO_REPO_LIMIT, PRO_SCAN_LIMIT } from "../lib/plan";
import { pool } from "@workspace/db";

const router = Router();

router.use("/admin", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

async function requireAdmin(req: AuthedRequest, res: any, next: any) {
  if (!req.userId || !(await adminCheck(req.userId))) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}

const since = z.iso.datetime().optional();
const directory = z.object({
  search: z.string().trim().max(254).default(""),
  plan: z.enum(["all", "free", "pro"]).default("all"),
  day: z.iso.date().optional(),
  since,
  id: z.uuid().optional(),
  page: z.number().int().min(0).max(100000).default(0),
}).strict();

router.get("/admin/traction", requireAuth, requireAdmin, async (req, res) => {
  const input = since.safeParse(req.query.since);
  if (!input.success) return void res.status(400).json({ error: "Invalid timestamp" });
  try {
    const { rows } = await pool.query(tractionSQL, [ADMIN_EMAIL, input.data ?? null]);
    res.json({ ...rows[0], proLimit: PRO_SCAN_LIMIT, freeLimit: FREE_SCAN_LIMIT, repoLimit: PRO_REPO_LIMIT });
  } catch {
    req.log.error("Could not read customer trends");
    res.status(503).json({ error: "Customer trends unavailable" });
  }
});

// Keep email searches out of URLs and access logs. This endpoint is read-only.
router.post("/admin/customers", requireAuth, requireAdmin, async (req, res) => {
  const input = directory.safeParse(req.body);
  if (!input.success) return void res.status(400).json({ error: "Invalid customer filter" });
  const { search, plan, day, since, id, page } = input.data;
  try {
    const { rows } = await pool.query(customerSQL, [
      ADMIN_EMAIL, search, plan, day ?? null, since ?? null, id ?? null, page * 20,
    ]);
    res.json({ users: rows.slice(0, 20), more: rows.length > 20 });
  } catch {
    req.log.error("Could not read customer directory");
    res.status(503).json({ error: "Customer directory unavailable" });
  }
});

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
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  try {
    const result = await pool.query(`
      SELECT u.id, u.email, u.created_at,
             COALESCE(g.plan, 'free') AS plan,
             COALESCE(g.monthly_scans_used, g.scans_used, 0)::int AS scans_used,
             COALESCE(g.monthly_scans_limit, g.scans_limit, 1)::int AS scans_limit,
             g.pro_expires_at
        FROM auth.users u
        LEFT JOIN public.usage g ON g.owner = u.id
       WHERE ($1 = '' OR lower(u.email) LIKE lower('%' || $1 || '%'))
       ORDER BY u.created_at DESC
       LIMIT 100`, [search]);
    res.json({ users: result.rows });
  } catch (error) {
    req.log.error({ err: error }, "Could not load admin users");
    res.status(500).json({ error: "Could not load users" });
  }
});

router.post("/admin/users/:userId/pro", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const targetId = req.params.userId;
  const days = Math.max(1, Math.min(3650, Number(req.body?.days ?? 30)));
  try {
    const result = await pool.query(`
      INSERT INTO public.usage (owner, scans_used, scans_limit, plan, pro_expires_at, monthly_scans_used, monthly_scans_limit, monthly_reset_at)
      VALUES ($1, 0, $2, 'pro', now() + ($3 * interval '1 day'), 0, $2, now() + interval '30 days')
      ON CONFLICT (owner) DO UPDATE SET
        plan = 'pro', scans_limit = $2, monthly_scans_limit = $2,
        pro_expires_at = CASE WHEN usage.pro_expires_at IS NULL OR usage.pro_expires_at < now() THEN now() + ($3 * interval '1 day') ELSE usage.pro_expires_at + ($3 * interval '1 day') END
      RETURNING plan, pro_expires_at, monthly_scans_used, monthly_scans_limit`, [targetId, PRO_SCAN_LIMIT, days]);
    if (!result.rows[0]) { res.status(404).json({ error: "User not found" }); return; }
    res.json({ user: result.rows[0] });
  } catch (error) {
    req.log.error({ err: error }, "Could not grant Pro");
    res.status(500).json({ error: "Could not grant Pro" });
  }
});

router.post("/admin/users/:userId/revoke-pro", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    await pool.query(`UPDATE public.usage SET plan = 'free', scans_limit = 1, monthly_scans_limit = 1, pro_expires_at = now() WHERE owner = $1`, [req.params.userId]);
    res.json({ ok: true });
  } catch (error) {
    req.log.error({ err: error }, "Could not revoke Pro");
    res.status(500).json({ error: "Could not revoke Pro" });
  }
});

router.get("/admin/me", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try { res.json(await ensurePlanForUser(req.userId!)); }
  catch { res.status(500).json({ error: "Could not load admin plan" }); }
});

// Private simulation only. Never mutate the payment provider or purchased limits.
const adjustment=z.object({
  owner:z.uuid(),id:z.uuid(),shared:z.int().min(-100000).max(100000),
  energy:z.int().min(-100000).max(100000),reason:z.string().trim().min(5).max(200)
}).strict();

router.post("/admin/vibeflow/adjust", requireAuth,requireAdmin,async(req:AuthedRequest,res)=>{
  if(!flowEnabled||process.env.VIBEFLOW_ADJUSTMENTS!=="true"||process.env.VIBEFLOW_OPERATOR_ID!==req.userId)
    return void res.sendStatus(403);
  const parsed=adjustment.safeParse(req.body);
  if(!parsed.success)return void res.sendStatus(400);
  const x=parsed.data;
  try{
    const {rows:[row]}=await pool.query("select vf.adjust($1,$2,$3,$4,$5,$6) applied",
      [x.owner,x.id,req.userId,x.shared,x.energy,x.reason]);
    res.json(row);
  }catch{res.status(409).json({error:"Adjustment not confirmed. Reconcile before retrying."})}
});
router.post("/admin/vibeflow/review",requireAuth,requireAdmin,async(req,res)=>{
  if(!flowEnabled)return void res.sendStatus(404);
  const input=z.object({owner:z.uuid()}).strict().safeParse(req.body);
  if(!input.success)return void res.sendStatus(400);
  const owner=input.data.owner;
  const meter=await summary(owner);
  const {rows:[health]}=await pool.query(`select
    (select count(*)::integer from vf.discrepancies where owner=$1) as drift,
    (select count(*)::integer from vf.entry where owner=$1 and kind='deny' and occurred>now()-interval '24 hours') as denials,
    (select count(*)::integer from vf.entry where owner=$1 and kind='expire' and occurred>now()-interval '24 hours') as expired,
    (select count(*)::integer from public.dodo_webhook_events where not processed) as unapplied_events`,[owner]);
  res.json({health,meter});
});

export default router;
