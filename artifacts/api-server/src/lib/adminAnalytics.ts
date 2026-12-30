// All reporting dates are UTC. Plan access can be manual, so it is never counted as revenue.
// Keep the admin account and its own testing activity out of customer metrics.
const accounts = `
  select u.id, u.email, u.created_at as joined, u.last_sign_in_at as signed_in,
    u.email_confirmed_at is not null as verified,
    case when g.plan = 'pro' and (g.pro_expires_at is null or g.pro_expires_at > now())
      then 'pro' else 'free' end as plan, g.pro_expires_at as expires,
    case when g.monthly_reset_at > now() then coalesce(g.monthly_scans_used, g.scans_used, 0)
      else 0 end as scans, g.monthly_reset_at as resets
  from auth.users u left join public.usage g on g.owner=u.id
  where u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and lower(u.email) <> lower($1) and u.email <> '' and u.created_at <= now()`;

// One snapshot, including days with no activity. The joins below aggregate accounts
// and archived checks separately so a customer with several projects counts once.
export const tractionSQL = `
with customers as (${accounts}),
clock as (select (now() at time zone 'UTC')::date as today),
days as (select today - n as day from clock, generate_series(0,89) n),
joins as (
  select (joined at time zone 'UTC')::date as day, count(*)::int as signups
  from customers group by 1
), checks as (
  select (r.created at time zone 'UTC')::date as day, count(*)::int as checks,
    count(distinct r.owner)::int as active
  from vs_workspace.runs r join customers c on c.id=r.owner, clock
  where r.created >= ((today-89)::timestamp at time zone 'UTC') and r.created <= now()
  group by 1
)
select now() as updated, count(*)::int as total,
  count(*) filter (where plan='pro')::int as pro,
  count(*) filter (where verified)::int as verified,
  count(*) filter (where joined > $2::timestamptz)::int as unseen,
  coalesce(sum(scans),0)::int as scans,
  (select count(*)::int from public.protected_repositories p join customers a on a.id=p.owner
    where p.status='protected') as repositories,
  (select count(*)::int from public.protection_events e
    join public.protected_repositories p on p.repo=e.repo
    join customers a on a.id=p.owner where e.created_at >= now()-interval '30 days') as events,
  (select coalesce(json_agg(latest order by joined desc,id desc),'[]'::json) from
    (select id,email,joined,plan from customers order by joined desc,id desc limit 4) latest) as latest,
  (select json_agg(json_build_object('day',d.day,'signups',coalesce(j.signups,0),
    'checks',coalesce(k.checks,0),'active',coalesce(k.active,0)) order by d.day)
    from days d left join joins j using(day) left join checks k using(day)) as daily
from customers`;

// Page before joining repository activity. Only return counts and timestamps,
// never repository names, source, tokens, finding text or auth metadata.
export const customerSQL = `
with customers as (${accounts}),
page as (
  select * from customers
  where ($2 = '' or strpos(lower(email), lower($2)) > 0)
    and ($3 = 'all' or plan=$3)
    and ($4::date is null or (joined at time zone 'UTC')::date=$4::date)
    and ($5::timestamptz is null or joined > $5::timestamptz)
    and ($6::uuid is null or id=$6::uuid)
  order by joined desc,id desc limit 21 offset $7
)
select c.*, info.repositories, info.last_check, coalesce(info.history,'{}'::json) as history
from page c cross join lateral (
  select (select count(*)::int from public.protected_repositories
          where owner=c.id and status='protected') as repositories,
    max(latest) as last_check, json_object_agg(day,amount) as history
  from (
    select (r.created at time zone 'UTC')::date as day, count(*)::int as amount,
      max(r.created) as latest
    from public.protected_repositories p join vs_workspace.runs r on r.project=p.id and r.owner=p.owner
    where p.owner=c.id and r.created >= (((now() at time zone 'UTC')::date-29)::timestamp at time zone 'UTC')
      and r.created<=now() group by 1
  ) daily
) info order by c.joined desc,c.id desc`;
