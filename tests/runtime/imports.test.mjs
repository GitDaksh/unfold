import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import {
  claim,
  fail,
  publish,
  renew,
  stage,
  subscribe,
  subscription,
  unsubscribe,
  reserveAdmission,
  ImportLimit,
} from "@unfold/storage";
import { migrate, withDatabase } from "./database.mjs";

const revision = {
  id: 73,
  name: "unfold-test/library",
  sha: "a".repeat(40),
  branch: "main",
};
const payload = { entries: [], limit: "directory-limit" };

test("fences stale workers, hides staging, cancels subscribers independently and caps retries", async () => {
  await withDatabase(async (url, pool) => {
    await migrate(url);
    const [first, second] = await Promise.all([
      subscribe(pool, "one", revision),
      subscribe(pool, "two", revision),
    ]);
    const [a, b] = await Promise.all([claim(pool), claim(pool)]);
    assert.ok(Boolean(a) !== Boolean(b));
    const old = a ?? b;
    assert.equal(await stage(pool, old, payload), true);
    assert.equal(
      (await subscription(pool, "one", first.id, true)).inventory,
      null,
    );
    await pool.query(
      "UPDATE import_jobs SET lease_until=now()-interval '1 second' WHERE id=$1",
      [old.id],
    );
    const fresh = await claim(pool);
    assert.equal(fresh.attempt, 2);
    assert.equal(
      (await pool.query("SELECT inventory FROM import_jobs")).rows[0].inventory,
      null,
    );
    assert.equal(await renew(pool, old), false);
    assert.equal(await stage(pool, old, payload), false);
    assert.equal(await publish(pool, old), false);
    await fail(pool, old, "unavailable", null);
    assert.equal(await unsubscribe(pool, "one", first.id), true);
    assert.equal(await unsubscribe(pool, "one", first.id), true);
    assert.equal(await stage(pool, fresh, payload), true);
    assert.equal(await unsubscribe(pool, "two", second.id), true);
    assert.equal(await publish(pool, fresh), false);
    assert.equal(
      (await subscription(pool, "one", first.id, true)).state,
      "cancelled",
    );
    assert.equal(
      (await pool.query("SELECT inventory FROM import_jobs")).rows[0].inventory,
      null,
    );
    const retry = await subscribe(pool, "two", revision);
    for (let attempt = 1; attempt <= 3; attempt++) {
      const lease = await claim(pool);
      assert.equal(lease.attempt, attempt);
      await stage(pool, lease, payload);
      await fail(pool, lease, "upstream", new Date(0));
    }
    assert.equal(await claim(pool), undefined);
    assert.equal(
      (await subscription(pool, "two", retry.id, true)).state,
      "failed",
    );
    assert.equal(
      (await subscription(pool, "two", retry.id, true)).inventory,
      null,
    );
    assert.equal(await subscription(pool, "other", retry.id, true), undefined);
    assert.equal(await unsubscribe(pool, "other", retry.id), false);
    await Promise.all(
      Array.from({ length: 6 }, () => reserveAdmission(pool, "two")),
    );
    await assert.rejects(reserveAdmission(pool, "two"), ImportLimit);
  });
});

test("applies client and installation admission budgets independently and expires the window", async () => {
  await withDatabase(async (url, pool) => {
    await migrate(url);
    for (let i = 0; i < 20; i++)
      await reserveAdmission(pool, String(i), "client");
    await assert.rejects(reserveAdmission(pool, "new", "client"), ImportLimit);
    for (let i = 20; i < 60; i++) await reserveAdmission(pool, String(i));
    await assert.rejects(reserveAdmission(pool, "separate"), ImportLimit);
    await pool.query(
      "UPDATE import_admissions SET created_at=now()-interval '61 seconds'",
    );
    await reserveAdmission(pool, "new", "client");
  });
});

async function until(read, accepts) {
  for (let n = 0; n < 160; n++) {
    const result = await read();
    if (accepts(result)) return result;
    await delay(100);
  }
  throw Error("Timed out waiting for expected import state");
}
async function localPort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
function launch(script, env) {
  const child = spawn(
    process.execPath,
    ["--import", resolve("tests/runtime/github-fixture.mjs"), script],
    { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let log = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (chunk) => {
      log = (log + chunk).slice(-4000);
    });
  return {
    child,
    logs: () => log,
    stop: async (signal = "SIGTERM") => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const closed = once(child, "exit");
      child.kill(signal);
      await closed;
    },
  };
}

test("production import API and restarted worker publish one pinned inventory and recheck access", {
  timeout: 90_000,
}, async (t) => {
  await withDatabase(async (url, pool) => {
    await migrate(url);
    const runtime = new URL(process.env.DATABASE_URL);
    runtime.pathname = new URL(url).pathname;
    const dir = await mkdtemp(join(tmpdir(), "unfold-import-"));
    const port = await localPort(),
      origin = `http://127.0.0.1:${port}`;
    const env = {
      DATABASE_URL: runtime.href,
      UNFOLD_DURABLE_IMPORTS: "1",
      IMPORT_TEST_DIR: dir,
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
    };
    const web = launch(
      existsSync("/web/apps/web/server.js")
        ? "/web/apps/web/server.js"
        : "apps/web/.next/standalone/apps/web/server.js",
      env,
    );
    let worker;
    const post = (extra = {}) =>
      fetch(origin + "/api/imports", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...extra },
        body: JSON.stringify({ url: "https://github.com/" + revision.name }),
      });
    const get = (id, cookie) =>
      fetch(origin + "/api/imports/" + id, { headers: { cookie } });
    try {
      await until(
        () =>
          fetch(origin + "/health/live")
            .then((r) => r.ok)
            .catch(() => false),
        Boolean,
      );
      assert.equal(
        (await post({ origin: "https://other.example" })).status,
        403,
      );
      const admitted = await Promise.all([post(), post()]);
      const readers = [];
      for (const response of admitted) {
        assert.equal(response.status, 202, await response.clone().text());
        const cookie = response.headers.get("set-cookie");
        assert.match(cookie, /HttpOnly/i);
        assert.match(cookie, /SameSite=strict/i);
        readers.push({
          id: (await response.json()).id,
          cookie: cookie.split(";")[0],
        });
      }
      const [one, two] = readers;
      assert.equal((await get(two.id, one.cookie)).status, 404);
      const del = (reader) =>
        fetch(origin + "/api/imports/" + reader.id, {
          method: "DELETE",
          headers: { origin, cookie: reader.cookie },
        });
      assert.equal((await del(one)).status, 200);
      await writeFile(join(dir, "hold"), "");
      worker = launch("apps/indexer/dist/main.js", {
        ...env,
        IMPORT_TEST_WORKER: "1",
      });
      const status = () => get(two.id, two.cookie).then((r) => r.json());
      await until(status, (s) => s.state === "fetching");
      await worker.stop("SIGKILL");
      await pool.query(
        "UPDATE import_jobs SET lease_until=now()-interval '1 second'",
      );
      await rm(join(dir, "hold"));
      worker = launch("apps/indexer/dist/main.js", {
        ...env,
        IMPORT_TEST_WORKER: "1",
      });
      const ready = await until(status, (s) => s.state === "ready");
      assert.deepEqual(ready.snapshot, {
        name: revision.name,
        branch: "main",
        sha: revision.sha,
        entries: [
          { path: "lib.ts", kind: "file", size: 24, sha: "b".repeat(40) },
        ],
        limit: null,
        partial: false,
      });
      assert.deepEqual(
        (await pool.query("SELECT state,attempt FROM import_jobs")).rows,
        [{ state: "ready", attempt: 2 }],
      );
      assert.equal(
        (await (await get(one.id, one.cookie)).json()).snapshot,
        undefined,
      );
      assert.equal((await post({ cookie: two.cookie })).status, 200);
      await writeFile(join(dir, "deny"), "");
      const denied = await get(two.id, two.cookie);
      assert.equal(denied.status, 404);
      assert.equal((await denied.json()).snapshot, undefined);
      assert.deepEqual(
        (await pool.query("SELECT state,inventory FROM import_jobs")).rows,
        [{ state: "failed", inventory: null }],
      );
      await rm(join(dir, "deny"));
      await writeFile(join(dir, "hold-visibility"), "");
      const next = await post({ cookie: two.cookie });
      assert.equal(next.status, 202);
      const nextId = (await next.json()).id;
      await until(
        () =>
          pool.query(
            "SELECT 1 FROM import_jobs WHERE inventory IS NOT NULL AND state='fetching'",
          ),
        (r) => r.rowCount === 1,
      );
      assert.equal(
        (await (await get(nextId, two.cookie)).json()).snapshot,
        undefined,
      );
      await writeFile(join(dir, "deny"), "");
      await rm(join(dir, "hold-visibility"));
      const failed = await until(
        () => get(nextId, two.cookie).then((r) => r.json()),
        (s) => s.state === "failed",
      );
      assert.equal(failed.error, "unavailable");
      assert.equal(
        (
          await pool.query(
            "SELECT FROM import_jobs WHERE inventory IS NOT NULL",
          )
        ).rowCount,
        0,
      );
    } catch (error) {
      t.diagnostic(web.logs());
      if (worker) t.diagnostic(worker.logs());
      throw error;
    } finally {
      await worker?.stop();
      await web.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
