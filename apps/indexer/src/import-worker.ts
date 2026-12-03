import { setTimeout as delay } from "node:timers/promises";
import { GitHubError, publicRepository, readTree } from "@unfold/github";
import {
  claim,
  expireInventories,
  fail,
  publish,
  renew,
  stage,
  type createPool,
  type Lease,
} from "@unfold/storage";

type Pool = ReturnType<typeof createPool>;

export async function processImport(
  pool: Pool,
  stopping: AbortSignal,
): Promise<boolean> {
  const job = await claim(pool);
  if (!job) return false;
  const lost = new AbortController();
  const signal = AbortSignal.any([
    stopping,
    lost.signal,
    AbortSignal.timeout(5 * 60_000),
  ]);
  // Each renewal completes before the next. Abort GitHub reads immediately on a lost fence.
  async function heartbeat(lease: Lease) {
    while (!signal.aborted) {
      await delay(10_000, undefined, { signal });
      if (!(await renew(pool, lease))) lost.abort();
    }
  }
  const beat = heartbeat(job).catch(() => {
    if (!signal.aborted) lost.abort();
  });
  try {
    const inventory = await readTree(job.name, job.sha, signal);
    signal.throwIfAborted();
    if (!(await stage(pool, job, inventory))) return true;
    const current = await publicRepository(
      `https://github.com/${job.name}`,
      signal,
    );
    if (String(current.id) !== job.repository_id)
      throw new GitHubError("unavailable", "Repository unavailable.");
    signal.throwIfAborted();
    await publish(pool, job);
  } catch (error) {
    if (stopping.aborted || lost.signal.aborted) return true;
    const code = error instanceof GitHubError ? error.code : "worker_error";
    // A missing tree can be specific to the pinned revision.
    const transient = ["worker_error", "timeout", "upstream", "quota"].includes(
      code,
    );
    const soonest = Date.now() + 1000 * 2 ** job.attempt;
    const retry = transient
      ? new Date(
          Math.max(
            soonest,
            error instanceof GitHubError ? (error.retryAt ?? 0) : 0,
          ),
        )
      : null;
    await fail(pool, job, code, retry);
  } finally {
    lost.abort();
    await beat;
  }
  return true;
}

export async function runWorker(pool: Pool, signal: AbortSignal) {
  let nextCleanup = 0;
  while (!signal.aborted) {
    try {
      if (Date.now() >= nextCleanup) {
        await expireInventories(pool);
        nextCleanup = Date.now() + 60_000;
      }
      if (await processImport(pool, signal)) continue;
    } catch {
      if (!signal.aborted) console.warn("Import queue temporarily unavailable");
    }
    await delay(1000, undefined, { signal }).catch(() => {});
  }
}
