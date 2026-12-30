-- Staging-only enrollment from an explicitly approved, isolated test account.
-- No automatic plan inference. Start a fresh shadow window and retain the old counters as a reference.
\set ON_ERROR_STOP on
begin;
insert into vf.policy(owner,capacity,energy)
 select id,:'capacity'::int,:'energy'::int from auth.users where id=:'owner'::uuid
 on conflict do nothing;
select vf.prepare(:'owner'::uuid);
select p.owner,p.month,p.capacity,p.energy,p.used,p.f_used,
 u.plan,u.monthly_scans_used as existing_web,u.monthly_reset_at as web_reset,
 a.period as existing_foxy_month,a.used as existing_foxy
 from vf.period p left join public.usage u using(owner) left join public.foxy_access a using(owner)
 where p.owner=:'owner'::uuid order by p.month desc limit 1;
commit;
