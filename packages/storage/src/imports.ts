import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export class ImportLimit extends Error {}
type Revision = { id: number; name: string; branch: string; sha: string };
type State = "queued" | "fetching" | "ready" | "failed" | "cancelled";
export type Inventory = {
  entries: {
    path: string;
    size: number;
    kind: "file" | "folder" | "symlink" | "submodule";
    sha: string;
  }[];
  limit: string | null;
};
type Job = { id: string; state: State };
export type Lease = {
  id: string;
  attempt: number;
  name: string;
  sha: string;
  repository_id: string;
};

const config = createHash("sha256")
  .update("github-tree-v1/2000-entries/16-directories/4-MiB")
  .digest("hex");

async function transaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Serialize the short admission transactions only. Network calls never hold database locks.
export async function reserveAdmission(
  pool: Pool,
  session: string,
  client: string | null = null,
): Promise<void> {
  await transaction(pool, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(308412, 1)");
    await c.query(
      "DELETE FROM import_admissions WHERE created_at <= now() - interval '1 minute'",
    );
    const counts = (
      await c.query<{ total: number; owned: number; client_total: number }>(
        "SELECT count(*)::int total, count(*) FILTER (WHERE session_hash=$1)::int owned, count(*) FILTER (WHERE client_hash=$2)::int client_total FROM import_admissions",
        [session, client],
      )
    ).rows[0];
    if (
      !counts ||
      counts.total >= 60 ||
      counts.owned >= 6 ||
      counts.client_total >= 20
    )
      throw new ImportLimit();
    await c.query(
      "INSERT INTO import_admissions(session_hash,client_hash) VALUES ($1,$2)",
      [session, client],
    );
  });
}

export async function subscribe(
  pool: Pool,
  session: string,
  revision: Revision,
) {
  return transaction(pool, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(308412, 2)");
    await c.query("DELETE FROM import_jobs WHERE expires_at <= now()");
    await c.query(
      "INSERT INTO repositories(github_id,full_name) VALUES ($1,$2) ON CONFLICT (github_id) DO UPDATE SET full_name=excluded.full_name",
      [revision.id, revision.name],
    );
    const key = [revision.id, revision.sha, "inventory-v1", config];
    await c.query(
      "INSERT INTO snapshots(repository_id,commit_sha,analyzer_version,config_digest) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      key,
    );
    const snapshot = (
      await c.query<{ id: string }>(
        "SELECT id FROM snapshots WHERE (repository_id,commit_sha,analyzer_version,config_digest)=($1,$2,$3,$4)",
        key,
      )
    ).rows[0];
    if (!snapshot) throw new Error("Missing snapshot identity");
    let job = (
      await c.query<Job>(
        "SELECT id,state FROM import_jobs WHERE snapshot_id=$1 AND state IN ('queued','fetching','ready') FOR UPDATE",
        [snapshot.id],
      )
    ).rows[0];
    if (!job) {
      const { rows } = await c.query(
        "SELECT count(*)::int AS active FROM import_jobs WHERE state IN ('queued','fetching')",
      );
      if (rows[0].active >= 64) throw new ImportLimit();
      job = (
        await c.query<Job>(
          "INSERT INTO import_jobs(snapshot_id) VALUES ($1) RETURNING id,state",
          [snapshot.id],
        )
      ).rows[0];
    }
    if (!job) throw new Error("Missing import job");
    const id = randomUUID();
    await c.query(
      "INSERT INTO import_requests(id,job_id,session_hash,branch) VALUES ($1,$2,$3,$4)",
      [id, job.id, session, revision.branch],
    );
    return { id, state: job.state, sha: revision.sha };
  });
}

type Subscription = {
  name: string;
  repository_id: string;
  branch: string;
  sha: string;
  retry_at: Date | null;
  state: State;
  error_code: string | null;
  inventory: Inventory | null;
};
export async function subscription(
  pool: Pool,
  session: string,
  id: string,
  includeInventory = false,
) {
  return (
    await pool.query<Subscription>(
      `
    SELECT r.full_name AS name,r.github_id AS repository_id,q.branch,s.commit_sha AS sha,
      CASE WHEN q.cancelled THEN 'cancelled' ELSE j.state END AS state,
      CASE WHEN NOT q.cancelled THEN j.error_code END AS error_code,
      CASE WHEN NOT q.cancelled AND j.state='queued' AND j.available_at>now() THEN j.available_at END AS retry_at,
      CASE WHEN $3 AND NOT q.cancelled AND j.state='ready' THEN j.inventory END AS inventory
    FROM import_requests q JOIN import_jobs j ON j.id=q.job_id
    JOIN snapshots s ON s.id=j.snapshot_id JOIN repositories r ON r.github_id=s.repository_id
    WHERE q.id=$1 AND q.session_hash=$2 AND j.expires_at>now()`,
      [id, session, includeInventory],
    )
  ).rows[0];
}

export async function unsubscribe(pool: Pool, session: string, id: string) {
  return transaction(pool, async (c) => {
    const job = (
      await c.query<{ id: string }>(
        `SELECT j.id FROM import_jobs j JOIN import_requests q ON j.id=q.job_id
      WHERE q.id=$1 AND q.session_hash=$2 AND j.expires_at>now() FOR UPDATE OF j`,
        [id, session],
      )
    ).rows[0];
    if (!job) return false;
    await c.query("UPDATE import_requests SET cancelled=true WHERE id=$1", [
      id,
    ]);
    await c.query(
      `UPDATE import_jobs SET state='cancelled',lease_until=NULL,inventory=NULL
      WHERE id=$1 AND state IN ('queued','fetching') AND NOT EXISTS (SELECT FROM import_requests WHERE job_id=$1 AND NOT cancelled)`,
      [job.id],
    );
    return true;
  });
}

export async function claim(pool: Pool): Promise<Lease | undefined> {
  return transaction(pool, async (c) => {
    await c.query(`UPDATE import_jobs SET state='failed',error_code='lease_expired',lease_until=NULL,inventory=NULL
      WHERE state='fetching' AND attempt=3 AND lease_until<=clock_timestamp()`);
    return (
      await c.query<Lease>(`
      WITH candidate AS (
        SELECT id FROM import_jobs WHERE expires_at>now() AND attempt<3 AND
          ((state='queued' AND available_at<=now()) OR (state='fetching' AND lease_until<=now()))
        ORDER BY available_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
      ), leased AS (
        UPDATE import_jobs j SET state='fetching',attempt=j.attempt+1,lease_until=clock_timestamp()+interval '30 seconds',
          inventory=NULL,error_code=NULL FROM candidate WHERE j.id=candidate.id RETURNING j.*
      )
      SELECT j.id,j.attempt,s.commit_sha AS sha,r.full_name AS name,r.github_id AS repository_id
      FROM leased j JOIN snapshots s ON s.id=j.snapshot_id JOIN repositories r ON r.github_id=s.repository_id`)
    ).rows[0];
  });
}

const fence =
  "id=$1 AND attempt=$2 AND state='fetching' AND lease_until>clock_timestamp() AND expires_at>clock_timestamp()";

export async function renew(pool: Pool, lease: Lease) {
  return (
    (
      await pool.query(
        `UPDATE import_jobs SET lease_until=clock_timestamp()+interval '30 seconds' WHERE ${fence}`,
        [lease.id, lease.attempt],
      )
    ).rowCount === 1
  );
}
export async function stage(pool: Pool, lease: Lease, inventory: Inventory) {
  return (
    (
      await pool.query(
        `UPDATE import_jobs SET inventory=$3::jsonb WHERE ${fence}`,
        [lease.id, lease.attempt, JSON.stringify(inventory)],
      )
    ).rowCount === 1
  );
}
export async function publish(pool: Pool, lease: Lease) {
  return (
    (
      await pool.query(
        `UPDATE import_jobs SET state='ready',lease_until=NULL WHERE ${fence} AND inventory IS NOT NULL`,
        [lease.id, lease.attempt],
      )
    ).rowCount === 1
  );
}
export async function fail(
  pool: Pool,
  lease: Lease,
  code: string,
  retryAt: Date | null,
) {
  await pool.query(
    `UPDATE import_jobs SET state=CASE WHEN $4::timestamptz IS NOT NULL AND attempt<3 THEN 'queued' ELSE 'failed' END,
    inventory=NULL,lease_until=NULL,error_code=$3,available_at=coalesce($4,now()) WHERE ${fence}`,
    [lease.id, lease.attempt, code, retryAt],
  );
}

export async function expireInventories(pool: Pool) {
  await pool.query("DELETE FROM import_jobs WHERE expires_at<=now()");
  await pool.query(
    "DELETE FROM import_admissions WHERE created_at<=now()-interval '1 minute'",
  );
}

// Requiring a new successful public lookup before a later import protects stale cached inventories.
export async function revokeRepository(pool: Pool, repositoryId: string) {
  await pool.query(
    `UPDATE import_jobs j SET state='failed',error_code='unavailable',inventory=NULL,lease_until=NULL
    FROM snapshots s WHERE j.snapshot_id=s.id AND s.repository_id=$1 AND j.state IN ('queued','fetching','ready')`,
    [repositoryId],
  );
}
