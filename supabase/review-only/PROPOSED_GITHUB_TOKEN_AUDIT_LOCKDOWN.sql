-- NOT a deployable migration. Review server role access and owner policies separately.
-- Local review material only. The fixture opens and rolls back the transaction.
-- Refuse every database except the disposable CI fixture database.
DO $$ BEGIN
 IF current_database() <> 'foxy_apex_fixture' OR current_user <> 'postgres'
    OR current_setting('apex.fixture', true) IS DISTINCT FROM 'isolated' THEN
   RAISE EXCEPTION 'Disposable fixture database required';
 END IF;
REVOKE ALL PRIVILEGES ON TABLE public.github_tokens FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Users can manage their own github token" ON public.github_tokens;
-- Defense in depth. No anon or authenticated policy grants access to tokens.
ALTER TABLE public.github_tokens ENABLE ROW LEVEL SECURITY;

-- Audit records may be read by the owner but must not be client-writable.
REVOKE ALL PRIVILEGES ON TABLE public.audit_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audit_runs TO authenticated;
-- Keep existing owner-scoped audit_runs_select_own SELECT policy.
END; $$;
