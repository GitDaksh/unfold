import type { NextRequest } from "next/server";
import { repoName, resolveRepository } from "@unfold/github";
import { reserveAdmission, subscribe } from "@unfold/storage";
import {
  clientBucket,
  database,
  failure,
  json,
  mutation,
  remember,
  repositoryUrl,
  session,
} from "../../../features/imports/http";

export async function POST(request: NextRequest) {
  try {
    const secure = mutation(request);
    const url = await repositoryUrl(request);
    repoName(url);
    const pool = database();
    const owner = session(request, true);
    await reserveAdmission(pool, owner.hash, clientBucket(request));
    const revision = await resolveRepository(url, request.signal);
    const result = await subscribe(pool, owner.hash, revision);
    const location = `/api/imports/${result.id}`;
    const response = json(
      { ...result, statusUrl: location },
      result.state === "ready" ? 200 : 202,
    );
    response.headers.set("Location", location);
    remember(response, owner.token, secure);
    return response;
  } catch (error) {
    return failure(error);
  }
}
