import { pool } from "@workspace/db";
import { randomUUID } from "node:crypto";

export const mode = process.env.VIBEFLOW_MODE;
export const flowEnabled = mode === "shadow" || mode === "pilot";
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Web hooks are observations only until billing migration is qualified. A shadow failure
// must never turn an already delivered result into an error or mutate legacy credit.
export async function observe(
  owner: string,
  product: "public" | "audit" | "protected" | "pr" | "push",
  key?: string,
) {
  if (!flowEnabled) return;
  const id = key && uuid.test(key) ? key : randomUUID();
  try {
    if(product==="push"){
      if(!key||!uuid.test(key))throw Error("Missing delivery identity");
      await pool.query("insert into vf.included_push(owner,delivery) select owner,$2 from vf.policy where owner=$1 on conflict do nothing",[owner,id]);
      return;
    }
    await pool.query(
      `select case when vf.admit($1,$2,$3)='held'
      then vf.meter($1,$2,$3,'consume') end`,
      [owner, id, product],
    );
  } catch {
    console.warn("[vibeflow] shadow observation failed", product);
  }
}

export async function summary(owner: string) {
  const {
    rows: [{ m }],
  } = await pool.query("select vf.prepare($1)::text m", [owner]);
  if (!m) return null;
  const {
    rows: [data],
  } = await pool.query(
    `
    select b.month,l.*,p.notify_at,
      coalesce((select count(*)::int from vf.job j join vf.ticket t using(owner,request_id)
        where j.owner=b.owner and j.month=b.month and j.state='held' and t.deferred),0) deferred_held,
      case when u.plan='pro' and (u.pro_expires_at is null or u.pro_expires_at>now()) then 'pro' else 'free' end as legacy_plan,
      case when a.period=b.month then a.used else 0 end as legacy_used,
      (select coalesce(sum(5-attempts),0)::int from vf.pass x join vf.job j using(owner,request_id)
       where x.owner=b.owner and j.state='spent' and x.expires>now()) as included,
      (b.month+interval '1 month') at time zone 'UTC' as resets,
      (select count(*)::int from vf.pass x join vf.job j using(owner,request_id)
       where x.owner=b.owner and j.state='spent' and x.expires>now() and x.attempts<5) as passes,
      (select count(*)::int from vf.entry e where e.owner=b.owner and e.month=b.month and kind='verification') as rechecks,
      (select json_object_agg(product,total) from
        (select product,sum(used) total from vf.entry e where e.owner=b.owner and e.month=b.month and product is not null group by product) t) products,
      (select json_agg(t) from (select id,occurred,kind,product,used,held from vf.entry e
       where e.owner=b.owner and e.month=b.month order by id desc limit 25) t) history
    from vf.period b join vf.policy p using(owner) left join public.usage u using(owner) left join public.foxy_access a using(owner)
    cross join lateral vf.limits(b.owner,b.month) l where b.owner=$1 and b.month=$2`,
    [owner, m],
  );
  if (!data) throw Error("Capacity snapshot unavailable");
  const ceiling = data.tier === "foxy_pro" ? data.energy : Number(data.legacy_plan === "pro" ?
      process.env.FOXY_PRO_MONTHLY_LIMIT : process.env.FOXY_FREE_MONTHLY_LIMIT);
  if (!Number.isSafeInteger(ceiling) || ceiling <= 0) throw Error("Invalid connected limit");
  return { ...data, mode, effective: Math.max(0,Math.min(data.remaining,ceiling-data.legacy_used-data.deferred_held)) };
}

type WebProduct = "public" | "protected" | "audit";
export type WebHold = { owner: string; product: WebProduct; id: string };

export class CapacityError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// An opt-in, private pilot. Existing accounts retain their original limits.
export async function reserveWeb(
  owner: string,
  product: WebProduct,
  key?: string,
): Promise<WebHold | undefined> {
  if (mode !== "pilot") return;
  if (key !== undefined && !uuid.test(key))
    throw new CapacityError(400, "Invalid request identifier.");
  const id = key ?? randomUUID();
  const {
    rows: [row],
  } = await pool.query("select vf.admit($1,$2,$3) state", [
    owner,
    id,
    product,
  ]);
  if (row.state === "unenrolled") return;
  if (row.state === "denied")
    throw new CapacityError(
      429,
      "Capacity limit reached. No overages. Local Foxy checks remain available.",
    );
  if (row.state !== "held")
    throw new CapacityError(
      409,
      "Request already submitted. Check your usage history.",
    );
  return { owner, id, product };
}
export async function releaseWeb(hold?: WebHold) {
  if (!hold) return;
  try {
    await pool.query("select vf.meter($1,$2,$3,'release')", [
      hold.owner,
      hold.id,
      hold.product,
    ]);
  } catch {
    console.warn("[vibeflow] release pending expiry", hold.product);
  }
}
