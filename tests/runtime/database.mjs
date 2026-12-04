import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Client } from "pg";
import { createPool } from "@unfold/storage";

const exec = promisify(execFile);
const adminUrl = process.env.TEST_DATABASE_URL;
assert.ok(adminUrl, "TEST_DATABASE_URL must name a disposable PostgreSQL instance");

export async function withDatabase(run) {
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

export function migrate(databaseUrl) {
  return exec(process.execPath, ["packages/storage/dist/migrate.js"], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}
