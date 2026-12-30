import { pool } from "@workspace/db";
import { SECURITY_CHECK_CATALOG } from "./securityCheckCatalog";
import { z } from "zod";

const ids = new Set<string>(SECURITY_CHECK_CATALOG.map((c) => c.id));
export const rule = z.string().refine((s) => ids.has(s));
export const policySchema = z
  .object({
    block: z
      .array(rule)
      .max(ids.size)
      .refine((a) => new Set(a).size === a.length),
    exceptions: z
      .array(
        z
          .object({
            rule,
            path: z.string().min(1).max(512),
            reason: z.string().trim().min(5).max(240),
            until: z.string().datetime(),
          })
          .strict(),
      )
      .max(30),
    memory: z.enum(["default", "ownership", "regression", "coverage"]),
  })
  .strict();
export type Policy = z.infer<typeof policySchema>;
export const defaults: Policy = { block: [], exceptions: [], memory: "default" };
export type ProjectKey = { id: string; owner: string };
type Finding = { check: string; severity: string; filePath: string; line: number };

export function conclusion(findings: Finding[], policy: Policy, now = Date.now()) {
  if (
    findings.some(
      (f) =>
        f.severity === "Critical" ||
        f.severity === "High" ||
        (policy.block.includes(f.check) &&
          !policy.exceptions.some(
            (x) => x.rule === f.check && x.path === f.filePath && Date.parse(x.until) > now,
          )),
    )
  )
    return "failure";
  return findings.length ? "neutral" : "success";
}
export async function readSettings(p: ProjectKey) {
  const { rows } = await pool.query(
    "select version,policy,cadence,due from vs_workspace.settings where project=$1 and owner=$2",
    [p.id, p.owner],
  );
  const row = rows[0];
  return row
    ? { ...row, policy: policySchema.parse(row.policy) }
    : { version: 0, policy: defaults, cadence: "off", due: null };
}

// Only retain rule IDs, severity and locations. Never store matched text, source or arbitrary descriptions.
export function locations(findings: Finding[]) {
  return findings
    .filter(
      (f) =>
        ["High", "Critical", "Medium"].includes(f.severity) &&
        typeof f.filePath === "string" &&
        f.filePath.length <= 1024 &&
        Number.isSafeInteger(f.line) &&
        f.line >= 0 &&
        f.line <= 2147483647 &&
        typeof f.check === "string" &&
        /^[a-z0-9_-]{1,96}$/i.test(f.check),
    )
    .sort(
      (a, b) =>
        ["Critical", "High", "Medium"].indexOf(a.severity) - ["Critical", "High", "Medium"].indexOf(b.severity),
    )
    .slice(0, 500)
    .map(({ severity, filePath, line, check }, n) => ({ n, severity, path: filePath, line, rule: check }));
}
export async function saveRun(
  p: ProjectKey,
  input: {
    sha: string;
    kind: string;
    pr?: number;
    base?: string;
    delivery?: string;
    outcome: string;
    findings: Finding[];
  },
) {
  const items = locations(input.findings);
  const { rows } = await pool.query(
    `with added as (
 insert into vs_workspace.runs(project,owner,sha,kind,pr,base_sha,delivery,outcome,total,recorded)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(project,delivery) do nothing returning id), saved as (
 insert into vs_workspace.items(run,n,severity,rule,path,line)
 select added.id,i.n,i.severity,i.rule,i.path,i.line from added cross join
 jsonb_to_recordset($11::jsonb) as i(n int,severity text,rule text,path text,line int) returning run) select id from added`,
    [
      p.id,
      p.owner,
      input.sha,
      input.kind,
      input.pr,
      input.base,
      input.delivery,
      input.outcome,
      input.findings.length,
      items.length,
      JSON.stringify(items),
    ],
  );
  return rows[0]?.id as string | undefined;
}

export function runReportWorker() {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await pool.query("select vs_workspace.collect_reports()");
    } catch {
      console.error(
        "Scheduled workspace reports unavailable. Check the workspace migration and API database role.",
      );
    } finally {
      busy = false;
    }
  }
  void tick();
  setInterval(tick, 60000).unref();
}
