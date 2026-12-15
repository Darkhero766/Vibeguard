BEGIN;
CREATE TABLE public.support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('export','deletion')),
  state text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested','reviewing','fulfilled','declined','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_open_request ON public.support_requests(owner, kind)
  WHERE state IN ('requested','reviewing');
CREATE INDEX support_requests_queue ON public.support_requests(state,created_at);
CREATE TABLE public.hosted_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('scans','audit','protection')),
  state text NOT NULL DEFAULT 'running' CHECK (state IN ('running','finished','failed','denied','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  http_status integer,
  cancel_requested boolean NOT NULL DEFAULT false
);
CREATE INDEX hosted_jobs_recent ON public.hosted_jobs(created_at DESC);
CREATE TABLE public.hosted_intake (
  kind text PRIMARY KEY CHECK (kind IN ('scans','audit','protection')),
  paused boolean NOT NULL DEFAULT false
);
INSERT INTO public.hosted_intake(kind) VALUES ('scans'),('audit'),('protection');
ALTER TABLE public.hosted_intake ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hosted_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_requests, public.hosted_jobs, public.hosted_intake FROM PUBLIC, anon, authenticated;
COMMIT;
