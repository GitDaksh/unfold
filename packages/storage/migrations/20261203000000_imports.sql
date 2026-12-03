-- Up Migration
CREATE TABLE public.import_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  snapshot_id bigint NOT NULL REFERENCES public.snapshots(id),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','fetching','ready','failed','cancelled')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt BETWEEN 0 AND 3),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  error_code text,
  inventory jsonb,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  CHECK ((state = 'fetching') = (lease_until IS NOT NULL)),
  CHECK (state <> 'ready' OR inventory IS NOT NULL),
  CHECK (inventory IS NULL OR state IN ('fetching', 'ready'))
);
CREATE UNIQUE INDEX one_live_inventory ON public.import_jobs(snapshot_id)
  WHERE state IN ('queued','fetching','ready');
CREATE INDEX claim_import ON public.import_jobs(available_at,id) WHERE state IN ('queued','fetching');
CREATE INDEX expire_import ON public.import_jobs(expires_at);
CREATE TABLE public.import_requests (
  id uuid PRIMARY KEY,
  job_id bigint NOT NULL REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  session_hash text NOT NULL,
  branch text NOT NULL,
  cancelled boolean NOT NULL DEFAULT false
);
CREATE INDEX import_subscribers ON public.import_requests(job_id) WHERE NOT cancelled;
CREATE INDEX session_imports ON public.import_requests(session_hash);
CREATE TABLE public.import_admissions (
  client_hash text,
  session_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recent_admissions ON public.import_admissions(created_at);
GRANT SELECT, INSERT ON public.repositories, public.snapshots TO unfold_runtime;
GRANT UPDATE (full_name) ON public.repositories TO unfold_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_jobs, public.import_requests, public.import_admissions TO unfold_runtime;
GRANT USAGE ON SEQUENCE public.snapshots_id_seq, public.import_jobs_id_seq TO unfold_runtime;
