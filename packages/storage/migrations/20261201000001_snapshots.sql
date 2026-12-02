-- Up Migration
CREATE TABLE public.snapshots (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  repository_id bigint NOT NULL REFERENCES public.repositories (github_id),
  commit_sha text NOT NULL CHECK (commit_sha ~ '^[a-f0-9]{40}$'),
  analyzer_version text NOT NULL CHECK (length(analyzer_version) > 0),
  config_digest text NOT NULL CHECK (config_digest ~ '^[a-f0-9]{64}$'),
  UNIQUE (repository_id, commit_sha, analyzer_version, config_digest)
);
