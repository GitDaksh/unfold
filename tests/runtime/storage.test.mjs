import assert from "node:assert/strict";
import test from "node:test";
import { runner } from "node-pg-migrate";
import { createPool, schemaReady } from "@unfold/storage";
import { migrate, withDatabase } from "./database.mjs";

test("empty database becomes ready after simultaneous and repeated migrations", async () => {
  await withDatabase(async (url, pool) => {
    assert.equal(await schemaReady(pool), false);
    await Promise.all([migrate(url), migrate(url)]);
    await migrate(url);
    assert.equal(await schemaReady(pool), true);
    const result = await pool.query("SELECT name FROM pgmigrations ORDER BY id");
    assert.deepEqual(result.rows.map(row => row.name), [
      "20261201000000_repositories",
      "20261201000001_snapshots",
      "20261203000000_imports",
    ]);
  });
});

test("upgrade preserves an existing repository and enforces snapshot identity", async () => {
  await withDatabase(async (url, pool) => {
    await runner({
      databaseUrl: url, dir: "packages/storage/migrations", direction: "up",
      migrationsTable: "pgmigrations", count: 1,
    });
    await pool.query("INSERT INTO repositories VALUES (42, 'team/library')");
    assert.equal(await schemaReady(pool), false);
    await migrate(url);
    assert.deepEqual((await pool.query("SELECT full_name FROM repositories")).rows, [
      { full_name: "team/library" },
    ]);
    const insert = (id) => pool.query(
      "INSERT INTO snapshots (repository_id, commit_sha, analyzer_version, config_digest) VALUES ($1, $2, $3, $4)",
      [id, "a".repeat(40), "1", "b".repeat(64)],
    );
    await insert(42);
    await assert.rejects(insert(42), { code: "23505" });
    await assert.rejects(insert(77), { code: "23503" });
  });
});

test("runtime role can probe the schema and cannot delete repositories or create tables", async () => {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    assert.equal(await schemaReady(pool), true);
    await assert.rejects(pool.query("DELETE FROM repositories WHERE false"), { code: "42501" });
    await assert.rejects(pool.query("CREATE TABLE forbidden_table (id int)"), { code: "42501" });
  } finally {
    await pool.end();
  }
});

test("the inventory migration preserves previously recorded snapshot identities", async () => {
  await withDatabase(async (url, pool) => {
    await runner({ databaseUrl: url, dir: "packages/storage/migrations", direction: "up", migrationsTable: "pgmigrations", count: 2 });
    await pool.query("INSERT INTO repositories VALUES (31, 'team/prior')");
    const result = await pool.query("INSERT INTO snapshots(repository_id,commit_sha,analyzer_version,config_digest) VALUES (31,$1,'prior',$2) RETURNING id", ["e".repeat(40), "f".repeat(64)]);
    await migrate(url);
    assert.deepEqual((await pool.query("SELECT id FROM snapshots WHERE analyzer_version='prior'")).rows, result.rows);
    assert.equal((await pool.query("SELECT count(*)::int AS jobs FROM import_jobs")).rows[0].jobs, 0);
  });
});
