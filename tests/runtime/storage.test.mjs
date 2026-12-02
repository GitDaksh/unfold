import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { promisify } from "node:util";
import { Client } from "pg";
import { runner } from "node-pg-migrate";
import { createPool, schemaReady } from "@unfold/storage";

const exec = promisify(execFile);
const adminUrl = process.env.TEST_DATABASE_URL;
assert.ok(adminUrl, "TEST_DATABASE_URL must name a disposable PostgreSQL instance");

async function withDatabase(run) {
  const database = `unfold_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    const url = new URL(adminUrl);
    url.pathname = `/${database}`;
    const pool = createPool(url.href);
    try {
      await run(url.href, pool);
    } finally {
      await pool.end();
    }
  } finally {
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${database}"`);
    } finally {
      await admin.end();
    }
  }
}

function migrate(databaseUrl) {
  return exec(process.execPath, ["packages/storage/dist/migrate.js"], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}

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

test("runtime role can probe the schema and cannot write or create tables", async () => {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    assert.equal(await schemaReady(pool), true);
    await assert.rejects(pool.query("DELETE FROM repositories WHERE false"), { code: "42501" });
    await assert.rejects(pool.query("CREATE TABLE forbidden_table (id int)"), { code: "42501" });
  } finally {
    await pool.end();
  }
});
