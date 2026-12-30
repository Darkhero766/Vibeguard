-- Local review material only. The fixture opens and rolls back the transaction.
-- Refuse every database except the disposable CI fixture database.
DO $$ BEGIN
 IF current_database() <> 'foxy_apex_fixture' OR current_user <> 'postgres'
    OR current_setting('apex.fixture', true) IS DISTINCT FROM 'isolated' THEN
   RAISE EXCEPTION 'Disposable fixture database required';
 END IF;
REVOKE ALL PRIVILEGES ON TABLE public.usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.usage TO authenticated;
DROP POLICY IF EXISTS "Users can update their own usage" ON public.usage;
DROP POLICY IF EXISTS "Users can insert their own usage" ON public.usage;
-- Keep "Users can view their own usage" SELECT RLS policy so authenticated
-- users can only read their own records.
END; $$;
