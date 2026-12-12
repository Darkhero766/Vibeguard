-- Apply only after staging approval. Access is mediated by the API database role.
CREATE TABLE public.foxy_access (
  owner uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text UNIQUE CHECK (length(token_hash) = 64),
  expires_at timestamptz NOT NULL,
  period date NOT NULL DEFAULT (date_trunc('month', now() AT TIME ZONE 'UTC')::date),
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0)
);
ALTER TABLE public.foxy_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.foxy_access FROM PUBLIC, anon, authenticated;
