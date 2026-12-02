-- Up Migration
CREATE TABLE public.repositories (
  github_id bigint PRIMARY KEY CHECK (github_id > 0),
  full_name text NOT NULL CHECK (length(full_name) > 0)
);
