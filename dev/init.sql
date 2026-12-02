-- Local Compose bootstrap. Only the migration service receives the owner account.
CREATE ROLE unfold_runtime LOGIN PASSWORD 'unfold_local_runtime';
REVOKE TEMPORARY ON DATABASE unfold FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO unfold_runtime;
