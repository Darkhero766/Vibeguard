-- After pausing admissions, draining, and exporting the staging snapshot.
begin;
lock table vf.policy in access exclusive mode;
do $$begin
 if exists(select from vf.job where state='held') then raise exception 'Drain active reservations'; end if;
end$$;
drop function vf.sweep();
drop function vf.admit(uuid,uuid,text);
drop function vf.limits(uuid,date);
-- Retain binding history in the private schema.
alter table vf.enrollment rename to enrollment_retired_v3;
alter table vf.schedule rename to schedule_retired_v3;
alter table vf.device drop column recover_until;
commit;
