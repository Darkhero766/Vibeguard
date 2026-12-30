-- Private staging service role only. Schedule every five minutes. Each owner lock is short-lived.
-- Use autocommit in psql so owners are processed independently.
\set ON_ERROR_STOP on
select format('select vf.prepare(%L::uuid);',owner) from
  (select distinct owner from vf.job where state='held' and deadline<=now() limit 500) expired
\gexec
delete from vf.pairing where expires<=now();
delete from vf.device where expires<=now();
-- Admission IDs are retained while the ledger can replay them. No destructive ledger pruning here.
select count(*) as reconciliation_errors from vf.discrepancies;
select count(*) as overdue from vf.job where state='held' and deadline < now()-interval '10 minutes';
select product,kind,count(*) from vf.entry where occurred>now()-interval '1 day' group by product,kind;
