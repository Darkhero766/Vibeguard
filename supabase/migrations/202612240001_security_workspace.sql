-- Apply as the API database owner before rolling out the workspace.
begin;
create schema if not exists vs_workspace;
revoke all on schema vs_workspace from public, anon, authenticated;
create table vs_workspace.runs (
 id uuid primary key default gen_random_uuid(),
 project uuid not null references public.protected_repositories(id) on delete cascade,
 owner uuid not null, sha text not null, base_sha text, pr integer, delivery text,
 kind text not null check(kind in ('baseline','push','pull_request')),
 outcome text not null check(outcome in ('scanned','unconfirmed','failure','success','neutral','incomplete')),
 total int not null check(total>=0), recorded int not null check(recorded between 0 and 500),
 created timestamptz not null default now(), unique(project,delivery)
);
create index runs_retention on vs_workspace.runs(created);
create index runs_by_time on vs_workspace.runs(project,owner,created desc,id desc);
create index runs_by_pr on vs_workspace.runs(project,owner,pr,sha,base_sha,created desc) where pr is not null;
create table vs_workspace.items (
 run uuid references vs_workspace.runs(id) on delete cascade, n integer not null,
 severity text not null check(severity in ('Critical','High','Medium')),
 rule text not null, path text not null, line integer not null,
 state text not null default 'open' check(state in ('open','recheck','resolved')),
 updated timestamptz not null default now(), version integer not null default 0,
 primary key(run,n)
);
create table vs_workspace.activity (
 id bigint generated always as identity primary key, run uuid not null, n integer not null,
 action text not null, created timestamptz not null default now(),
 foreign key(run,n) references vs_workspace.items(run,n) on delete cascade
);
create index activity_by_item on vs_workspace.activity(run,n,created desc);
create table vs_workspace.settings (
 project uuid references public.protected_repositories(id) on delete cascade,
 owner uuid not null, version integer not null default 1, policy jsonb not null,
 cadence text not null check(cadence in ('off','weekly','monthly')), due timestamptz,
 primary key(project,owner)
);
create index report_due on vs_workspace.settings(due) where due is not null;
create table vs_workspace.reports (
 project uuid references public.protected_repositories(id) on delete cascade, owner uuid not null,
 period_start timestamptz not null, period_end timestamptz not null, cadence text not null,
 checks integer not null, observations integer not null, incomplete integer not null,
 primary key(project,owner,period_end)
);
create index reports_retention on vs_workspace.reports(period_end);
revoke all on all tables in schema vs_workspace from public,anon,authenticated;
-- A worker can catch up after a restart. Each period is consumed exactly once.
create function vs_workspace.collect_reports() returns integer language plpgsql
set search_path=pg_catalog,vs_workspace set timezone='UTC' as $$
declare job record; since timestamptz; processed integer := 0;
begin
 for job in select s.* from settings s join public.protected_repositories p
 on p.id=s.project and p.owner=s.owner where s.due<=now()
 order by s.due limit 25 for update of s skip locked loop
   since := job.due - case when job.cadence='weekly' then interval '7 days' else interval '1 month' end;
   insert into reports select job.project,job.owner,since,job.due,job.cadence,count(*),
    coalesce(sum(total),0),count(*) filter(where outcome in ('incomplete','unconfirmed') or recorded<total)
    from runs where project=job.project and owner=job.owner and created>=since and created<job.due
    on conflict do nothing;
   update settings set due=job.due+case when job.cadence='weekly' then interval '7 days' else interval '1 month' end
     where project=job.project and owner=job.owner;
   processed := processed+1;
 end loop;
 -- Bounded pruning so a cleanup pass cannot monopolize the pool.
 delete from runs where id in (select id from runs where created<now()-interval '120 days'
   order by created limit 100 for update skip locked);
 delete from reports where (project,owner,period_end) in
   (select project,owner,period_end from reports where period_end<now()-interval '2 years' limit 100 for update skip locked);
 return processed;
end; $$;
revoke all on function vs_workspace.collect_reports() from public,anon,authenticated;
commit;
