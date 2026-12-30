-- Requires vf. No customer enrollment or activation. Owner runs in a private test DB.
begin;
alter table vf.device add column recover_until timestamptz;
create table vf.schedule (
 version integer not null check(version>0), tier text not null check(tier in ('free','pro','foxy_pro')),
 capacity int not null check(capacity between 1 and 10000000),
 energy int not null check(energy>0), web int not null check(web>0),
 primary key(version,tier), check(energy+web<=capacity)
);
insert into vf.schedule values(3,'free',51,50,1),(3,'pro',510,500,10),(3,'foxy_pro',1510,1500,10);
create trigger immutable before update or delete or truncate on vf.schedule for each statement execute function vf.immutable();
-- An enrolled account uses its policy/period as the hard ceiling. Configure that
-- ceiling to cover the largest approved tier. Never reset spend on transitions.
create table vf.enrollment (
 owner uuid primary key references vf.policy,
 version int not null, paid_tier text not null default 'pro' check(paid_tier in ('pro','foxy_pro')),
 subscription_id text unique, paid_until timestamptz,
 foreign key(version,paid_tier) references vf.schedule(version,tier),
 check(paid_tier='pro' or (subscription_id is not null and paid_until is not null))
);
alter table vf.enrollment enable row level security;
alter table vf.schedule enable row level security;
revoke all on vf.schedule,vf.enrollment from public,anon,authenticated;

create function vf.limits(o uuid,m date) returns table(
 tier text,capacity int,energy int,web int,used int,held int,f_used int,f_held int,
 reserve_other int,web_remaining int,remaining int,reason text
) language sql stable as $$
 with snapshot as (
 select s.tier,least(b.capacity,s.capacity) c,least(b.energy,s.energy) e,s.web w,
 b.used u,b.held h,b.f_used f,b.f_held fh,p.reserve_other r
 from vf.period b join vf.policy p using(owner)
 left join vf.enrollment a using(owner)
 left join public.usage l using(owner)
 left join vf.schedule s on s.version=a.version and s.tier=case
 when l.plan='pro' and (l.pro_expires_at is null or l.pro_expires_at>statement_timestamp())
 then case when a.paid_until>statement_timestamp() then a.paid_tier else 'pro' end
 else 'free' end
 where b.owner=o and b.month=m and (a.owner is null or s.tier is not null))
 select tier,c,e,w,u,h,f,fh,r,
 greatest(0,least(c-u-h,w-(u+h-f-fh))),greatest(0,least(c-u-h-r,e-f-fh)),
 case when c<=u+h then 'capacity' when e<=f+fh then 'energy'
 when c<=u+h+r then 'reserved' else null end from snapshot
$$;

create function vf.admit(o uuid,rid uuid,prod text) returns text language plpgsql as $$
declare m date; l record;
begin
 m:=vf.prepare(o);
 if m is null then return 'unenrolled'; end if;
 if exists(select from vf.job where owner=o and request_id=rid) then return 'duplicate'; end if;
 select * into strict l from vf.limits(o,m);
 if (prod='foxy' and l.remaining=0) or (prod in ('public','audit','protected') and l.web_remaining=0) then
   insert into vf.job values(o,m,rid,prod,'denied',1,clock_timestamp());
   insert into vf.entry(owner,month,request_id,product,kind) values(o,m,rid,prod,'deny');
   return 'denied';
 end if;
 return vf.meter(o,rid,prod,'reserve');
end $$;
revoke all on function vf.limits(uuid,date), vf.admit(uuid,uuid,text) from public,anon,authenticated;
-- Bounded batches. Concurrent workers skip busy accounts. The same expiry
-- path runs inline before every admission, so the worker is not a billing clock.
create function vf.sweep() returns integer language plpgsql as $$
declare o uuid; n int:=0;
begin
 for o in select p.owner from vf.policy p where exists
   (select from vf.job j where j.owner=p.owner and j.state='held' and j.deadline<=now())
   order by p.owner limit 100 for update skip locked loop
   perform vf.prepare(o);
   n:=n+1;
 end loop;
 delete from vf.pairing where expires<=now();
 delete from vf.device where expires<=now();
 return n;
end $$;
revoke all on function vf.sweep() from public,anon,authenticated;
commit;
