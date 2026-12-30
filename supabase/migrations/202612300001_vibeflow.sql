-- Additive. Run with the private application role as owner. No price or account is seeded.
begin;
create schema vf;
revoke all on schema vf from public;

create table vf.pairing (
  code text primary key check(code ~ '^[0-9a-f]{12}$'),
  challenge text unique not null check(challenge ~ '^[0-9a-f]{64}$'),
  platform text not null check(platform in ('linux','darwin','win32','android','other')),
  owner uuid references auth.users(id) on delete cascade,
  expires timestamptz not null default clock_timestamp() + interval '5 minutes'
);
create index on vf.pairing(expires);
create table vf.device (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  platform text not null,
  access_hash text not null unique, refresh_hash text not null unique,
  issued timestamptz not null default now(), expires timestamptz not null default now()+interval '30 days',
  access_until timestamptz not null default now()+interval '15 minutes'
);
create index on vf.device(owner);
create table vf.admission (
  owner uuid references auth.users(id) on delete cascade,
  request_id uuid not null, created timestamptz not null default now(), primary key(owner, request_id)
);

-- Only explicitly enrolled accounts participate. New terms take effect at UTC rollover.
create table vf.policy (
  owner uuid primary key, -- billing history must not block deletion of auth.users
  capacity integer not null check(capacity between 1 and 10000000),
  energy integer not null check(energy between 0 and capacity),
  reserve_other integer not null default 0 check(reserve_other between 0 and 10000000),
  notify_at integer not null default 80 check(notify_at between 1 and 100)
);
create table vf.period (
  owner uuid not null references vf.policy(owner), month date not null,
  capacity integer not null check(capacity between 0 and 20000000),
  energy integer not null check(energy between 0 and capacity),
  used integer not null default 0 check(used>=0), held integer not null default 0 check(held>=0),
  f_used integer not null default 0 check(f_used between 0 and used),
  f_held integer not null default 0 check(f_held between 0 and held),
  primary key(owner,month), check(used+held<=capacity and f_used+f_held<=energy)
);
create table vf.job (
  owner uuid, month date not null, request_id uuid,
  product text not null check(product in ('foxy','public','protected','audit','pr')),
  state text not null check(state in ('held','spent','released','expired','refunded','denied')),
  units int not null check(units between 0 and 1),
  deadline timestamptz not null, primary key(owner,request_id),
  foreign key(owner,month) references vf.period
);
create index on vf.job(deadline,owner) where state='held';
create table vf.ticket (
  owner uuid, request_id uuid, device uuid not null,
  marker text not null check(marker ~ '^[a-f0-9]{64}$'),
  primary key(owner,request_id), unique(owner,marker),
  foreign key(owner,request_id) references vf.job
);
create index on vf.job(owner,deadline) where state='held';
create table vf.entry (
  id bigint generated always as identity primary key, owner uuid not null, month date not null,
  request_id uuid, product text, kind text not null check(kind in
    ('grant','reserve','consume','release','expire','refund','adjust','deny','verification','reconcile')),
  capacity int not null default 0, energy int not null default 0, used int not null default 0,
  held int not null default 0, schedule int not null default 1 check(schedule=1),
  occurred timestamptz not null default clock_timestamp(), actor uuid, reason text,
  foreign key(owner,month) references vf.period,
  foreign key(owner,request_id) references vf.job(owner,request_id),
  check(kind not in ('adjust','refund') or (actor is not null and length(trim(coalesce(reason,''))) between 5 and 200))
);
create index on vf.entry(owner,month,id desc);
create unique index on vf.entry(owner,request_id,kind) where kind<>'verification';
create function vf.immutable() returns trigger language plpgsql as $$
begin raise exception 'append only'; end $$;
create trigger immutable before update or delete or truncate on vf.entry for each statement execute function vf.immutable();

-- A receipt allows recording up to five local rechecks. Never authorizes another paid scan.
create table vf.pass (
  owner uuid, request_id uuid, context text not null check(context ~ '^[0-9a-f]{64}$'),
  expires timestamptz not null default now()+interval '30 minutes',
  attempts integer not null default 0 check(attempts between 0 and 5),
  primary key(owner,request_id), unique(owner,context),
  foreign key(owner,request_id) references vf.job
);
create table vf.recheck (
  owner uuid, request_id uuid, revision text check(revision ~ '^[0-9a-f]{64}$'),
  primary key(owner,request_id,revision), foreign key(owner,request_id) references vf.pass
);
create table vf.tuning (
  id uuid primary key, owner uuid, month date not null, actor uuid not null,
  delta integer not null, f_delta integer not null, reason text not null,
  foreign key(owner,month) references vf.period
);

-- Always acquire the policy lock before any period, job, or pass lock.
create function vf.prepare(o uuid) returns date language plpgsql as $$
declare p vf.policy; m date; j vf.job;
begin
 select * into p from vf.policy where owner=o for update;
 if not found then return null; end if;
 m:=date_trunc('month',clock_timestamp() at time zone 'UTC')::date;
 insert into vf.period(owner,month,capacity,energy) values(o,m,p.capacity,p.energy) on conflict do nothing;
 if found then
   insert into vf.entry(owner,month,kind,capacity,energy) values(o,m,'grant',p.capacity,p.energy);
 end if;
 for j in update vf.job set state='expired' where owner=o and state='held' and deadline<=clock_timestamp() returning * loop
   update vf.period set held=held-j.units,f_held=f_held-case when j.product='foxy' then j.units else 0 end
     where owner=o and month=j.month;
   insert into vf.entry(owner,month,request_id,product,kind,held) values(o,j.month,j.request_id,j.product,'expire',-j.units);
 end loop;
 return m;
end $$;

create function vf.meter(o uuid, rid uuid, prod text, action text, ctx text default null,
                         rev text default null, operator_id uuid default null, why text default null)
returns text language plpgsql as $$
declare m date; j vf.job; b vf.period; n integer; f integer; spare integer; decision text;
begin
 m:=vf.prepare(o);
 if m is null then return 'unenrolled'; end if;
 select * into j from vf.job where owner=o and request_id=rid;
 if found and j.product<>prod then return 'conflict'; end if;
 if action='reserve' then
   if j.owner is not null then return 'duplicate'; end if;
   -- Schedule 1. PR reviews are included and consume zero units.
   n:=case when prod='pr' then 0 else 1 end;
   f:=case when prod='foxy' then n else 0 end;
   select * into strict b from vf.period where owner=o and month=m;
   select reserve_other into spare from vf.policy where owner=o;
   decision:=case when b.used+b.held+n+(case when f>0 then spare else 0 end)>b.capacity
                  or b.f_used+b.f_held+f>b.energy then 'denied' else 'held' end;
   insert into vf.job values(o,m,rid,prod,decision,n,clock_timestamp()+interval '10 minutes');
   if decision='denied' then
     insert into vf.entry(owner,month,request_id,product,kind) values(o,m,rid,prod,'deny');
   else
     update vf.period set held=held+n,f_held=f_held+f where owner=o and month=m;
     insert into vf.entry(owner,month,request_id,product,kind,held) values(o,m,rid,prod,'reserve',n);
   end if;
   return decision;
 end if;
 if j.owner is null then return 'missing'; end if;
 if j.state='held' and action not in ('consume','release','verify') then return 'ineligible'; end if;
 f:=case when prod='foxy' then j.units else 0 end;
 if action in ('consume','release') and j.state='held' then
   n:=case when action='consume' then j.units else 0 end;
   decision:=case when action='consume' then 'spent' else 'released' end;
   update vf.period set held=held-j.units,f_held=f_held-f,used=used+n,f_used=f_used+n*f
     where owner=o and month=j.month;
   update vf.job set state=decision where owner=o and request_id=rid;
   insert into vf.entry(owner,month,request_id,product,kind,used,held) values(o,j.month,rid,prod,action,n,-j.units);
   if ctx is not null and f=1 and n=1 then
     insert into vf.pass(owner,request_id,context) values(o,rid,ctx);
   end if;
   return decision;
 elsif action='refund' and j.state='spent' then
   update vf.period set used=used-j.units,f_used=f_used-f where owner=o and month=j.month;
   update vf.job set state='refunded' where owner=o and request_id=rid;
   insert into vf.entry(owner,month,request_id,product,kind,used,actor,reason)
    values(o,j.month,rid,prod,action,-j.units,operator_id,why);
   return 'refunded';
 elsif action='verify' then
   if j.state<>'spent' or prod<>'foxy' or rev is null or not exists
      (select 1 from vf.pass where owner=o and request_id=rid and context=ctx and expires>clock_timestamp() and attempts<5)
      then return 'ineligible'; end if;
   insert into vf.recheck values(o,rid,rev) on conflict do nothing;
   if not found then return 'duplicate'; end if;
   update vf.pass set attempts=attempts+1 where owner=o and request_id=rid;
   insert into vf.entry(owner,month,request_id,product,kind) values(o,j.month,rid,prod,'verification');
   return 'included';
 end if;
 return j.state;
end $$;

create function vf.adjust(o uuid, rid uuid, actor_id uuid, amount int, fox int, why text)
returns boolean language plpgsql as $$
declare m date;
begin
 m:=vf.prepare(o);
 insert into vf.tuning values(rid,o,m,actor_id,amount,fox,why) on conflict do nothing;
 if not found then return false; end if;
 update vf.period set capacity=capacity+amount,energy=energy+fox where owner=o and month=m;
 insert into vf.entry(owner,month,kind,actor,capacity,energy,reason) values(o,m,'adjust',actor_id,amount,fox,why);
 return true;
end $$;
create view vf.discrepancies as
 select b.owner,b.month from vf.period b left join vf.entry e using(owner,month)
 group by b.owner,b.month having sum(e.used) is distinct from b.used or sum(e.held) is distinct from b.held
 or sum(e.capacity) is distinct from b.capacity or sum(e.energy) is distinct from b.energy
 or coalesce(sum(e.used) filter(where e.product='foxy'),0)<>b.f_used
 or coalesce(sum(e.held) filter(where e.product='foxy'),0)<>b.f_held;

do $$ declare t text; begin
 foreach t in array array['pairing','device','admission','policy','period','job','ticket','entry','pass','recheck','tuning'] loop
 execute format('alter table vf.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema vf from public;
revoke all on all functions in schema vf from public;
commit;
