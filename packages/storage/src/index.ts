import { Pool } from "pg";

export function createPool(connectionString: string | undefined): Pool {
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const pool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 1_500,
    statement_timeout: 1_500,
    query_timeout: 2_000,
  });
  // A disconnected idle client also emits an error outside a pending query.
  pool.on("error", () => console.warn("Database connection interrupted"));
  return pool;
}

export async function schemaReady(pool: Pool): Promise<boolean> {
  try {
    // Validate access to the expected schema even when it contains no snapshots.
    await pool.query(
      "SELECT j.attempt, q.session_hash, s.commit_sha, r.github_id FROM public.import_jobs j JOIN public.import_requests q ON q.job_id=j.id JOIN public.snapshots s ON s.id=j.snapshot_id JOIN public.repositories r ON r.github_id=s.repository_id LIMIT 0",
    );
    return true;
  } catch {
    return false;
  }
}

export * from "./imports.js";
