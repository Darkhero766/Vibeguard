import { Router, type Response } from "express";
import { pool } from "@workspace/db";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rateLimit";
import { getProtectedRepository } from "../lib/protectionStore";
import { getInstallationIdForUser, getInstallationToken } from "../lib/githubApp";
import { SECURITY_CHECK_CATALOG } from "../lib/securityCheckCatalog";
import { policySchema, readSettings } from "../lib/workspace";

const router = Router();
const path = z
  .string()
  .max(240)
  .regex(/^(?!\.{1,2}\/)[\w.-]+\/(?!\.{1,2}$)[\w.-]+$/);
const uuid = z.string().uuid();
const revision = z.number().int().min(0).max(2147483646);
const edit = z
  .object({
    run: uuid,
    n: z.number().int().min(0).max(499),
    version: revision,
    state: z.enum(["open", "recheck", "resolved"]),
  })
  .strict();
const settings = z
  .object({ version: revision, policy: policySchema, cadence: z.enum(["off", "weekly", "monthly"]) })
  .strict();
const pull = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  state: z.enum(["open", "closed"]),
  merged_at: z.string().nullable(),
  head: z.object({ sha: z.string().regex(/^[a-f0-9]{40}$/), ref: z.string() }),
  base: z.object({ sha: z.string().regex(/^[a-f0-9]{40}$/) }),
});
const fail = (res: Response, status: number, error: string) => {
  res.status(status).json({ error });
};
router.use(
  "/workspace",
  (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  },
  rateLimit({ name: "workspace", windowMs: 60000, max: 150 }),
  requireAuth,
);
router.all("/workspace/:view", async (req: AuthedRequest, res) => {
  try {
    const name = path.parse(req.query.repo);
    const project = await getProtectedRepository(name);
    if (!project || project.owner !== req.userId || project.status !== "protected")
      return fail(res, 404, "Repository unavailable.");
    const key = [project.id, project.owner];
    const view = req.params.view;
    if (req.method === "GET" && view === "summary") {
      const before = req.query.before === undefined ? null : uuid.parse(req.query.before);
      const runs = await pool.query(
        `select id,sha,kind,pr,outcome,total,recorded,created from vs_workspace.runs
 where project=$1 and owner=$2 and ($3::uuid is null or (created,id)<(select created,id from vs_workspace.runs where project=$1 and owner=$2 and id=$3))
 order by created desc,id desc limit 51`,
        [...key, before],
      );
      const config = await readSettings(project);
      res.json({
        repo: name,
        runs: runs.rows.slice(0, 50),
        more: runs.rows.length > 50,
        config,
        catalog: SECURITY_CHECK_CATALOG,
      });
      return;
    }
    if (req.method === "GET" && view === "run") {
      const run = uuid.parse(req.query.run);
      const result = await pool.query(
        `select id,sha,kind,pr,outcome,total,recorded,created from vs_workspace.runs
 where project=$1 and owner=$2 and id=$3`,
        [...key, run],
      );
      if (!result.rows[0]) return fail(res, 404, "Check unavailable.");
      res.json(result.rows[0]);
      return;
    }
    if (req.method === "GET" && view === "items") {
      const run = uuid.parse(req.query.run);
      const result = await pool.query(
        `select i.n,i.rule,i.path,i.line,i.severity,i.state,i.version,i.updated from vs_workspace.items i
 join vs_workspace.runs r on r.id=i.run where r.project=$1 and r.owner=$2 and r.id=$3 order by i.n`,
        [...key, run],
      );
      res.json({ run, items: result.rows });
      return;
    }
    if (req.method === "POST" && view === "triage") {
      const x = edit.parse(req.body);
      const result = await pool.query(
        `with changed as (
 update vs_workspace.items i set version=i.version+1,state=$6,updated=now() from vs_workspace.runs r
 where i.run=r.id and r.project=$1 and r.owner=$2 and i.run=$3 and i.n=$4 and i.version=$5 and i.state<>$6
 returning i.run,i.n)
 insert into vs_workspace.activity(run,n,action) select run,n,$6 from changed returning id`,
        [...key, x.run, x.n, x.version, x.state],
      );
      if (!result.rowCount) return fail(res, 409, "Finding changed. Refresh before editing.");
      res.json({ ok: true });
      return;
    }
    if (req.method === "GET" && view === "activity") {
      const result = await pool.query(
        `select a.created,a.action,i.n,i.path,i.line,i.rule,r.id as run,r.sha,r.pr
 from vs_workspace.activity a join vs_workspace.items i on i.run=a.run and i.n=a.n
 join vs_workspace.runs r on r.id=i.run where r.project=$1 and r.owner=$2 order by a.created desc,a.id desc limit 50`,
        key,
      );
      res.json({ activity: result.rows });
      return;
    }
    if (req.method === "POST" && view === "settings") {
      const x = settings.parse(req.body);
      if (
        x.policy.exceptions.some(
          (e) => Date.parse(e.until) > Date.now() + 90 * 86400000 || !x.policy.block.includes(e.rule),
        )
      )
        return fail(res, 400, "Exceptions must match a blocking rule and last at most 90 days.");
      const result = await pool.query(
        `with input as (
 select $1::uuid project,$2::uuid owner,$3::jsonb policy,$4::text cadence,
 case when $4='weekly' then (date_trunc('week',now() at time zone 'UTC')+interval '7 days') at time zone 'UTC'
 when $4='monthly' then (date_trunc('month',now() at time zone 'UTC')+interval '1 month') at time zone 'UTC' end due),
 added as (insert into vs_workspace.settings(project,owner,policy,cadence,due) select * from input where $5::int=0
 on conflict do nothing returning version),
 updated as (update vs_workspace.settings s set version=s.version+1,policy=i.policy,cadence=i.cadence,
 due=case when s.cadence=i.cadence then s.due else i.due end from input i
 where s.project=i.project and s.owner=i.owner and s.version=$5 returning s.version)
 select * from added union all select * from updated`,
        [...key, JSON.stringify(x.policy), x.cadence, x.version],
      );
      if (!result.rowCount) return fail(res, 409, "Settings changed. Refresh before editing.");
      res.json({ ok: true });
      return;
    }
    if (req.method === "GET" && view === "metrics") {
      const days = z.enum(["7", "30", "90"]).parse(req.query.days);
      // Keep run counts separate from item counts to avoid multiplying totals.
      const daily = await pool.query(
        `with scope as (
 select id, created,total,recorded,outcome from vs_workspace.runs
 where project=$1 and owner=$2 and created>=((now() at time zone 'UTC')::date-($3::int-1)) at time zone 'UTC'),
 checks as (select to_char(created at time zone 'UTC','YYYY-MM-DD') as day,
 count(*)::int checks, sum(total)::int observations,count(*) filter(where outcome in ('incomplete','unconfirmed') or recorded<total)::int incomplete
 from scope group by 1),
 resolutions as (select to_char(i.updated at time zone 'UTC','YYYY-MM-DD') as day,count(*)::int resolved
 from vs_workspace.items i join scope s on s.id=i.run where i.state='resolved' group by 1)
 select day,coalesce(c.checks,0) checks,coalesce(c.observations,0) observations,coalesce(c.incomplete,0) incomplete,
 coalesce(d.resolved,0) resolved from checks c full join resolutions d using(day) order by day`,
        [...key, days],
      );
      const states = await pool.query(
        `select i.state,i.severity,count(*)::int amount,
 percentile_cont(0.5) within group (order by greatest(0,extract(epoch from i.updated-r.created))::float8) filter (where i.state='resolved') as seconds
 from vs_workspace.runs r join vs_workspace.items i on r.id=i.run where r.project=$1 and r.owner=$2 and
 r.created>=((now() at time zone 'UTC')::date-($3::int-1)) at time zone 'UTC' group by grouping sets ((i.state,i.severity),(i.state))`,
        [...key, days],
      );
      const reports = await pool.query(
        `select period_start as start,period_end as finish,cadence,checks,observations,incomplete
 from vs_workspace.reports where project=$1 and owner=$2 order by period_end desc limit 24`,
        key,
      );
      res.json({
        daily: daily.rows,
        states: states.rows.filter((r) => r.severity !== null),
        median: states.rows.find((r) => r.state === "resolved" && r.severity === null)?.seconds ?? null,
        reports: reports.rows,
      });
      return;
    }
    if (req.method === "GET" && view === "pulls") {
      const page = z.coerce.number().int().min(1).max(1000).parse(req.query.page);
      const tab = z.enum(["open", "closed"]).parse(req.query.tab);
      const installation = await getInstallationIdForUser(req.userId!);
      if (!installation) return fail(res, 409, "Connect the GitHub App to view pull requests.");
      const token = await getInstallationToken(installation);
      const response = await fetch(
        "https://api.github.com/repos/" +
          name +
          "/pulls?sort=updated&direction=desc&state=" +
          tab +
          "&per_page=20&page=" +
          page,
        {
          headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
          redirect: "error",
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!response.ok)
        return fail(res, 502, "Cannot read pull requests. Check installation access or retry later.");
      const list = z
        .array(pull)
        .max(20)
        .safeParse(await response.json());
      if (!list.success) return fail(res, 502, "Unexpected GitHub response.");
      const pulls = list.data.map((x) => ({
        number: x.number,
        title: x.title.slice(0, 256),
        branch: x.head.ref.slice(0, 256),
        sha: x.head.sha,
        base: x.base.sha,
        state: x.merged_at ? "merged" : x.state,
      }));
      const result = await pool.query(
        `select p.number,latest.* from jsonb_to_recordset($3::jsonb) as p(number int,sha text,base text)
 cross join lateral (select id,sha,kind,pr,outcome,total,recorded,created from vs_workspace.runs
 where project=$1 and owner=$2 and pr=p.number and sha=p.sha and base_sha=p.base order by created desc limit 1) latest`,
        [...key, JSON.stringify(pulls)],
      );
      res.json({
        pulls: pulls.map((p) => ({ ...p, run: result.rows.find((r) => r.number === p.number) ?? null })),
        more: !!response.headers.get("link")?.includes('rel="next"'),
      });
      return;
    }
    fail(res, 404, "Unknown workspace operation.");
  } catch (error) {
    if (error instanceof z.ZodError) {
      fail(res, 400, "Invalid workspace request.");
      return;
    }
    req.log.error({ view: req.params.view }, "Workspace operation unavailable");
    fail(res, 503, "Workspace unavailable. Retry in a moment.");
  }
});
export default router;
