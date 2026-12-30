begin;
-- Existing holds already consumed a legacy unit. Never charge those a second time.
alter table vf.ticket add column deferred boolean not null default false;
alter table vf.enrollment add column defer_local boolean not null default false;

-- Lock in admission order. A client can only cancel an outstanding reservation
-- on its own device. It cannot credit a spent unit or submit a refund amount.
create function vf.finish_ticket(access_digest text, marker_digest text, action text, pass_marker text)
returns table(state text) language plpgsql security invoker set search_path = pg_catalog as $$
declare
 t vf.ticket;
 j vf.job;
 result text;
begin
 if action not in ('consume','release') or action is null or
    (pass_marker is not null and (pass_marker<>marker_digest or action<>'consume'))
 then raise exception 'invalid settlement'; end if;
 select x.* into t from vf.device d join vf.ticket x on x.owner=d.owner and x.device=d.id
 where d.access_hash=access_digest and x.marker=marker_digest
   and d.access_until>clock_timestamp() and d.expires>clock_timestamp() for update of d;
 if not found then return; end if;
 perform 1 from public.foxy_access a where a.owner=t.owner for update;
 if not found then raise exception 'missing legacy account'; end if;
 perform vf.prepare(t.owner);
 select * into strict j from vf.job where owner=t.owner and request_id=t.request_id for update;
 result:=vf.meter(t.owner,t.request_id,'foxy',action,pass_marker);
 if t.deferred and j.state='held' and result='spent' then
   -- A prior month's receipt must never overwrite current-month usage.
   update public.foxy_access a set used=case when a.period=j.month then a.used+1 else 1 end,
     period=j.month where a.owner=t.owner and a.period<=j.month;
 end if;
 return query select result;
end $$;
revoke all on function vf.finish_ticket(text,text,text,text) from public,anon,authenticated;
-- Included automatic push checks are observations, never web scan charges.
create table vf.included_push (
  owner uuid not null, delivery uuid not null,
  occurred timestamptz not null default clock_timestamp(),
  primary key(owner,delivery)
);
alter table vf.included_push enable row level security;
revoke all on vf.included_push from public,anon,authenticated;
create trigger immutable before update or delete or truncate on vf.included_push
for each statement execute function vf.immutable();
commit;
