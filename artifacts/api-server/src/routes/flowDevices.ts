import { Router, type IRouter } from "express";
import { randomBytes, createHmac, createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { flowEnabled, summary, uuid } from "../lib/vibeFlow";

const router: IRouter = Router();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const codePattern = /^[a-f0-9]{12}$/;
const opaque = /^[a-f0-9]{64}$/;
// Optional second random secret binds one short retry to the same caller.
// Store only hashes. A replay can recover the same credentials, never extend them.
function credentials(secret:string, retry:unknown) {
  function derive(scope:string){
    if(typeof retry!=="string"||!opaque.test(retry))return randomBytes(32).toString("hex");
    return createHmac("sha256",secret).update("vf3/"+scope+"/"+retry).digest("hex");
  }
  return {access:"fd_"+derive("access"),refresh:"fr_"+derive("refresh")};
}
async function recover(keys:ReturnType<typeof credentials>,retry:unknown){
  if(typeof retry!=="string"||!opaque.test(retry))return;
  const r=await pool.query("select id,owner from vf.device where access_hash=$1 and refresh_hash=$2 and recover_until>clock_timestamp() and expires>clock_timestamp()",[hash(keys.access),hash(keys.refresh)]);
  return r.rows[0];
}
router.post("/preview", requireAuth, async (req: AuthedRequest, res) => {
  const code = req.body?.code;
  if (typeof code !== "string" || !codePattern.test(code))
    return res.sendStatus(400);
  const {
    rows: [pair],
  } = await pool.query(
    "select platform from vf.pairing where code=$1 and owner is null and expires>now()",
    [code],
  );
  if (!pair) return res.sendStatus(410);
  return res.json({ platform: pair.platform, account: req.userId });
});
router.post("/confirm", requireAuth, async (req: AuthedRequest, res) => {
  const { code, account, confirmed } = req.body ?? {};
  if (
    typeof code !== "string" ||
    !codePattern.test(code) ||
    confirmed !== true ||
    account !== req.userId
  )
    return res.sendStatus(400);
  const result = await pool.query(
    "update vf.pairing set owner=$2 where code=$1 and owner is null and expires>clock_timestamp()",
    [code, req.userId],
  );
  return res.sendStatus(result.rowCount ? 204 : 410);
});

router.post("/exchange", async (req, res) => {
  const v = req.body?.verifier;
  if (typeof v !== "string" || !opaque.test(v)) return res.sendStatus(400);
  const keys = credentials(v,req.body?.retry);
  // Transactional redemption. Even a lost success response cannot mint a second session.
  const result = await pool.query(
    `with claimed as (
    delete from vf.pairing where challenge=$1 and owner is not null and expires>clock_timestamp() returning owner,platform
  ), initialized as (
    insert into public.foxy_access(owner,expires_at) select owner,now() from claimed on conflict do nothing
  ) insert into vf.device(owner,platform,access_hash,refresh_hash,recover_until)
    select owner,platform,$2,$3,clock_timestamp()+interval '90 seconds' from claimed returning id,owner`,
    [hash(v), hash(keys.access), hash(keys.refresh)],
  );
  const device=result.rows[0] ?? await recover(keys,req.body?.retry);
  if(!device)return res.sendStatus(401);
  return res.json({...keys,...device});
});

router.post("/refresh", async (req, res) => {
  const token = /^Bearer (fr_[a-f0-9]{64})$/.exec(
    req.get("authorization") || "",
  )?.[1];
  if (!token) return res.sendStatus(401);
  const keys = credentials(token,req.body?.retry);
  const result = await pool.query(
    `update vf.device set access_hash=$2,refresh_hash=$3,recover_until=clock_timestamp()+interval '90 seconds',
    access_until=least(expires,clock_timestamp()+interval '15 minutes')
    where refresh_hash=$1 and expires>clock_timestamp() returning id,owner`,
    [hash(token), hash(keys.access), hash(keys.refresh)],
  );
  const device=result.rows[0] ?? await recover(keys,req.body?.retry);
  if(!device)return res.sendStatus(401);
  return res.json({...keys,...device});
});

router.post("/logout", async (req, res) => {
  const token = /^Bearer (fr_[a-f0-9]{64})$/.exec(
    req.get("authorization") || "",
  )?.[1];
  if (!token) return res.sendStatus(401);
  const result = await pool.query(
    "delete from vf.device where refresh_hash=$1",
    [hash(token)],
  );
  return res.sendStatus(result.rowCount ? 204 : 401);
});
router.delete("/:id", requireAuth, async (req: AuthedRequest, res) => {
  if (typeof req.params.id !== "string" || !uuid.test(req.params.id))
    return res.sendStatus(400);
  const r = await pool.query("delete from vf.device where id=$1 and owner=$2", [
    req.params.id,
    req.userId,
  ]);
  return res.sendStatus(r.rowCount ? 204 : 404);
});
router.get("/", requireAuth, async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(
    "select id,platform,issued,expires from vf.device where owner=$1 and expires>now() order by issued desc",
    [req.userId],
  );
  return res.json({
    devices: rows,
    meter: flowEnabled ? await summary(req.userId!) : null,
  });
});
router.post("/preferences", requireAuth, async (req: AuthedRequest, res) => {
  const { reserve, notify } = req.body ?? {};
  if (
    !flowEnabled ||
    !Number.isInteger(reserve) ||
    reserve < 0 ||
    !Number.isInteger(notify) ||
    notify < 1 ||
    notify > 100
  )
    return res.sendStatus(400);
  const r = await pool.query(
    "update vf.policy set reserve_other=$2,notify_at=$3 where owner=$1 and capacity>=$2",
    [req.userId, reserve, notify],
  );
  return res.sendStatus(r.rowCount ? 204 : 400);
});
// This endpoint can settle only its own pending simulation. It cannot credit
// legacy plans or choose a price, account, product, settlement amount or paid service.
router.post("/finish", async (req, res) => {
  const token = /^Bearer (fd_[a-f0-9]{64})$/.exec(
    req.get("authorization") || "",
  )?.[1];
  const { context, outcome } = req.body ?? {};
  if (
    !flowEnabled ||
    !token ||
    typeof context !== "string" ||
    !opaque.test(context) ||
    !["failed", "complete", "findings"].includes(outcome)
  )
    return res.sendStatus(400);
  const {
    rows: [r],
  } = await pool.query(
    `select state from vf.finish_ticket($1,$2,$3,$4)`,
    [
      hash(token),
      hash(context),
      outcome === "failed" ? "release" : "consume",
      outcome === "findings" ? hash(context) : null,
    ],
  );
  if (!r) return res.sendStatus(404);
  return res.json({ state: r.state });
});
router.post("/verification", async (req, res) => {
  const token = /^Bearer (fd_[a-f0-9]{64})$/.exec(
    req.get("authorization") || "",
  )?.[1];
  const { context, revision } = req.body ?? {};
  if (
    !flowEnabled ||
    !token ||
    ![context, revision].every((x) => typeof x === "string" && opaque.test(x))
  )
    return res.sendStatus(400);
  const {
    rows: [r],
  } = await pool.query(
    `select vf.meter(d.owner,p.request_id,'foxy','verify',$2,$3) outcome
    from vf.device d join vf.pass p using(owner) join vf.ticket t using(owner,request_id) where d.id=t.device and d.access_hash=$1 and d.access_until>now()
    and d.expires>now() and p.context=$2`,
    [hash(token), hash(context), revision],
  );
  return res.json({ outcome: r?.outcome ?? "ineligible" });
});
export default router;
