import { Router, type IRouter } from "express";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import devices from "./flowDevices";
import { flowEnabled, mode, uuid, summary } from "../lib/vibeFlow";
const deviceMode = process.env.FOXY_DEVICES === "true";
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

if(deviceMode) router.use("/foxy/devices",devices);

// Dashboard authentication uses the existing user session, never the MCP key.
router.get("/foxy/account", requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(`
    SELECT (a.token_hash IS NOT NULL AND a.expires_at > now())
      ${deviceMode ? "OR EXISTS (SELECT 1 FROM vf.device d WHERE d.owner=me.id AND d.expires>now())" : ""} AS active,
           CASE WHEN a.period = date_trunc('month', now() AT TIME ZONE 'UTC')::date
                THEN a.used ELSE 0 END AS used,
           u.plan = 'pro' AND (u.pro_expires_at IS NULL OR u.pro_expires_at > now()) AS pro
    FROM (SELECT $1::uuid AS id) AS me
    LEFT JOIN public.foxy_access a ON a.owner = me.id
    LEFT JOIN public.usage u ON u.owner = me.id`, [req.userId]);
  const row = rows[0];
  const m=mode==="pilot" ? await summary(req.userId!) : null;
  res.json({ active: row.active === true, used: row.used, limit: m?.tier==="foxy_pro" ? m.energy : row.pro ? pro : free,
    ...(m ? {effective:m.effective, resets:m.resets}: {}) });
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
router.post("/foxy/pair", async (req, res) => {
  if(deviceMode && req.body?.protocol===2) {
    const {challenge,platform}=req.body;
    if(typeof challenge!=="string"||!/^[a-f0-9]{64}$/.test(challenge)||
       !["linux","android","darwin","win32","other"].includes(platform)) return res.sendStatus(400);
    const code=randomBytes(6).toString("hex");
    await pool.query("delete from vf.pairing where expires<=now()");
    const r=await pool.query(`insert into vf.pairing(code,challenge,platform)
      select $1,$2,$3 where (select count(*) from vf.pairing)<4096 on conflict do nothing`,[code,challenge,platform]);
    if(!r.rowCount) return res.sendStatus(429);
    return res.json({protocol:2,code});
  }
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
  const token = /^Bearer (f[xd]_[a-f0-9]{64})$/.exec(req.get("authorization") || "")?.[1];
  if (!token) return res.sendStatus(401);
  const device=token.startsWith("fd_");
  if(device&&!deviceMode) return res.sendStatus(401);
  const client = await pool.connect();
  let held=false;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`
      SELECT a.owner, a.period = date_trunc('month', now() AT TIME ZONE 'UTC')::date AS current_period,
             a.used, u.plan = 'pro' AND (u.pro_expires_at IS NULL OR u.pro_expires_at > now()) AS pro
      FROM public.foxy_access a LEFT JOIN public.usage u ON u.owner = a.owner
      WHERE ${device ? "a.owner=(select owner from vf.device where access_hash=$1 and access_until>now() and expires>now() for update)" :
        "a.token_hash = $1 AND a.expires_at > now()"} FOR UPDATE OF a`, [digest(token)]);
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return res.sendStatus(401);
    }
    const {rows:[clock]}=await client.query("select (date_trunc('month',now() at time zone 'UTC')+interval '1 month') at time zone 'UTC' resets");
    const blocked=(reason:string)=>res.status(429).json({error:"monthly_limit", reason, resets:clock.resets,
      alternatives:["local_scan","explain_finding","verify_remediation","previous_results"], overage:false});
    let budget;
    if(mode==="pilot"){
      const {rows:[{m}]}=await client.query("select vf.prepare($1)::text m",[row.owner]);
      if(m) {
        budget=(await client.query("select l.*, exists(select from vf.enrollment where owner=$1 and defer_local) deferred, (select count(*)::int from vf.job j join vf.ticket t using(owner,request_id) where j.owner=$1 and j.month=$2 and j.state='held' and t.deferred) deferred_held from vf.limits($1,$2) l",[row.owner,m])).rows[0];
        if(!budget)throw Error("Missing capacity contract");
      }
    }
    const limit=budget?.tier==="foxy_pro" ? budget.energy : row.pro ? pro : free;
    let used = row.current_period ? row.used : 0;
    const statusOnly=req.path.toLowerCase().replace(/\/$/, "") === "/foxy/status";
    if (!statusOnly) {
      if(budget?.deferred && !req.get("Idempotency-Key")) {
        await client.query("ROLLBACK");
        return res.status(428).json({error:"request_id_required",alternative:"local_scan"});
      }
      const key=req.get("Idempotency-Key") ?? (device ? undefined : randomUUID());
      if(flowEnabled || deviceMode) {
        if(!key||!uuid.test(key)) {await client.query("ROLLBACK"); return res.sendStatus(400);}
        const admission=await client.query("insert into vf.admission(owner,request_id) values($1,$2) on conflict do nothing",[row.owner,key]);
        if(!admission.rowCount) {await client.query("ROLLBACK");return res.sendStatus(409);}
        if(flowEnabled) {
          const context=device ? req.get("X-Foxy-Context")??null : null;
          if(context!==null&&!/^[a-f0-9]{64}$/.test(context)){await client.query("ROLLBACK");return res.sendStatus(400);}
          await client.query("SAVEPOINT shadow");
          try {
            const {rows:[{outcome}]}=await client.query("select vf.admit($1,$2,'foxy') outcome",[row.owner,key]);
            if(outcome==="held" && context) {
              await client.query("insert into vf.ticket(owner,request_id,device,marker,deferred) select $1,$2,id,$3,$5 from vf.device where access_hash=$4",[row.owner,key,digest(context),digest(token),budget?.deferred===true]);
              held=true;
            } else if(outcome==="held") await client.query("select vf.meter($1,$2,'foxy','consume')",[row.owner,key]);
            else if(outcome!=="unenrolled"&&mode==="pilot") {
              await client.query("COMMIT");
              return blocked(budget?.reason ?? "capacity");
            }
          } catch(e) {
            if(mode==="pilot") throw e;
            await client.query("ROLLBACK TO SAVEPOINT shadow");
            console.warn("[vibeflow] shadow observation failed","foxy");
          }
        }
      }
      if (used + (budget?.deferred_held ?? 0) >= limit) {
        await client.query("ROLLBACK");
        return blocked("energy");
      }
      if (!(held && budget?.deferred)) {
      used++;
      await client.query(`UPDATE public.foxy_access SET used = $2,
        period = date_trunc('month', now() AT TIME ZONE 'UTC')::date WHERE owner = $1`, [row.owner, used]);
      }
    }
    await client.query("COMMIT");
    return res.json({ ...(device?{account:row.owner,held}:{}), plan: row.pro ? "pro" : "free", used, limit, resets:clock.resets,
       ...(budget ? {tier:budget.tier, effective:Math.max(0,Math.min(limit-used-budget.deferred_held-(held && budget.deferred?1:0),budget.remaining-(statusOnly?0:1)))}:{}) });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

export default router;
