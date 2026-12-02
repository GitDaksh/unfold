import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const project = `unfold-test-${randomUUID()}`;
const env = { ...process.env, UNFOLD_WEB_PORT: "0", UNFOLD_INDEXER_PORT: "0" };

async function compose(...args) {
  const { stdout } = await exec("docker", ["compose", "-p", project, ...args], {
    env, maxBuffer: 8 * 1024 * 1024,
  });
  return stdout.trim();
}

async function expectProbe(origin, probe, status, label) {
  // After postgres restarts, a connection may take a moment to become usable.
  let lastFailure;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const response = await fetch(`${origin}/health/${probe}`, { signal: AbortSignal.timeout(3500) });
      assert.equal(response.status, status);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.deepEqual(await response.json(), { status: label });
      return;
    } catch (error) {
      lastFailure = error;
      await delay(250);
    }
  }
  throw lastFailure;
}

test("production web and indexer stay live across a PostgreSQL outage and recover", { timeout: 600_000 }, async (t) => {
  try {
    await compose("up", "--build", "-d", "--wait", "--wait-timeout", "120");
    const origins = await Promise.all([["web", "3000"], ["indexer", "3100"]].map(
      async ([service, port]) => `http://${await compose("port", service, port)}`,
    ));
    const checkBoth = (probe, status, label) => Promise.all(
      origins.map(origin => expectProbe(origin, probe, status, label)),
    );
    await checkBoth("ready", 200, "ready");
    t.diagnostic(await compose("run", "--rm", "--no-deps", "storage-tests"));

    await compose("stop", "db");
    await checkBoth("live", 200, "live");
    await checkBoth("ready", 503, "unavailable");

    await compose("start", "db");
    await checkBoth("ready", 200, "ready");
  } catch (error) {
    t.diagnostic(await compose("logs", "--no-color", "--tail", "60"));
    throw error;
  } finally {
    await compose("down", "--volumes", "--remove-orphans", "--rmi", "local");
  }
});
