BEGIN;
CREATE TABLE public.foxy_requests (
  owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period date NOT NULL,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, period, request_id)
);
CREATE TABLE public.operator_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor uuid NOT NULL,
  target uuid NOT NULL,
  action text NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.foxy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.foxy_requests, public.operator_events FROM PUBLIC, anon, authenticated;
COMMIT;
