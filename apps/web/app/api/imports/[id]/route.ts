import type { NextRequest } from "next/server";
import { GitHubError, publicRepository } from "@unfold/github";
import { revokeRepository, subscription, unsubscribe } from "@unfold/storage";
import {
  database,
  failure,
  json,
  mutation,
  session,
  unavailable,
} from "../../../../features/imports/http";

type Context = { params: Promise<{ id: string }> };
async function identifier(context: Context) {
  const { id } = await context.params;
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) unavailable();
  return id;
}
export async function GET(request: NextRequest, context: Context) {
  try {
    const id = await identifier(context);
    const owner = session(request).hash;
    const pool = database();
    let item = await subscription(pool, owner, id);
    if (!item) unavailable();
    if (item.state === "ready") {
      const repositoryId = item.repository_id;
      try {
        const current = await publicRepository(
          `https://github.com/${item.name}`,
          request.signal,
        );
        if (String(current.id) !== repositoryId)
          throw new GitHubError("unavailable", "Repository unavailable.");
      } catch (error) {
        if (error instanceof GitHubError && error.code === "unavailable")
          await revokeRepository(pool, repositoryId);
        throw error;
      }
      // Recheck ownership and publication after the network call. Cancellation can race a poll.
      item = await subscription(pool, owner, id, true);
      if (!item) unavailable();
    }
    const snapshot = item.inventory && {
      name: item.name,
      branch: item.branch,
      sha: item.sha,
      ...item.inventory,
      partial: item.inventory.limit !== null,
    };
    return json({
      id,
      state: item.state,
      error: item.error_code,
      retryAt: item.retry_at,
      ...((item.state === "queued" || item.state === "fetching") && {
        target: { name: item.name, branch: item.branch, sha: item.sha },
      }),
      ...(snapshot && { snapshot }),
    });
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(request: NextRequest, context: Context) {
  try {
    mutation(request);
    const id = await identifier(context);
    if (!(await unsubscribe(database(), session(request).hash, id)))
      unavailable();
    return json({ id, state: "cancelled" });
  } catch (error) {
    return failure(error);
  }
}
