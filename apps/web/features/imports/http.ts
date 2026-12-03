import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { GitHubError } from "@unfold/github";
import { createPool, ImportLimit } from "@unfold/storage";

let pool: ReturnType<typeof createPool> | undefined;
export function database() {
  if (process.env.UNFOLD_DURABLE_IMPORTS !== "1" || !process.env.DATABASE_URL)
    throw new HttpError(
      503,
      "offline",
      "Durable imports are unavailable on this deployment.",
    );
  pool ??= createPool(process.env.DATABASE_URL);
  return pool;
}
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}
export function unavailable(): never {
  throw new HttpError(404, "unavailable", "This import is unavailable.");
}
export function failure(error: unknown) {
  let problem: HttpError;
  if (error instanceof HttpError) problem = error;
  else if (error instanceof ImportLimit)
    problem = new HttpError(
      429,
      "admission",
      "The import queue is busy. Try again in a minute.",
    );
  else if (error instanceof GitHubError) {
    const status = {
      input: 400,
      unavailable: 404,
      empty: 422,
      quota: 429,
      timeout: 504,
      upstream: 502,
      response: 502,
      limit: 422,
      encoding: 422,
    }[error.code];
    problem = new HttpError(status, error.code, error.message);
  } else
    problem = new HttpError(
      503,
      "service_unavailable",
      "The import service is temporarily unavailable.",
    );
  const response = json(
    {
      code: problem.code,
      message: problem.message,
      retryable: problem.status >= 500 || problem.status === 429,
      requestId: randomUUID(),
    },
    problem.status,
  );
  if (problem.status === 429) {
    const seconds =
      error instanceof GitHubError && error.retryAt
        ? Math.ceil((error.retryAt - Date.now()) / 1000)
        : 60;
    response.headers.set("Retry-After", String(Math.max(1, seconds)));
  }
  return response;
}
export function mutation(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (
    !origin ||
    !host ||
    origin !== `${request.nextUrl.protocol}//${host}` ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new HttpError(403, "origin", "Use the import controls on this site.");
  const secure = request.nextUrl.protocol === "https:";
  if (
    !secure &&
    !["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname)
  )
    throw new HttpError(
      403,
      "https_required",
      "Use HTTPS to create an import.",
    );
  return secure;
}
// Enable only behind an ingress that overwrites X-Real-IP and blocks direct origin access.
export function clientBucket(request: NextRequest) {
  if (process.env.UNFOLD_TRUST_PROXY_IP !== "1") return null;
  const ip = request.headers.get("x-real-ip");
  if (!ip || !isIP(ip))
    throw new HttpError(
      503,
      "ingress",
      "The import service is temporarily unavailable.",
    );
  return createHash("sha256").update(ip).digest("hex");
}
const cookie = "unfold_import_session";
export function session(request: NextRequest, create = false) {
  let token = request.cookies.get(cookie)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!create) unavailable();
    token = randomBytes(32).toString("hex");
  }
  return { hash: createHash("sha256").update(token).digest("hex"), token };
}
export function remember(
  response: NextResponse,
  token: string,
  secure: boolean,
) {
  response.cookies.set(cookie, token, {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/",
    maxAge: 7 * 86400,
  });
}
export async function repositoryUrl(req: NextRequest) {
  if (
    req.headers.get("content-type")?.split(";")[0]?.trim() !==
    "application/json"
  )
    throw new HttpError(415, "content_type", "Send a JSON repository URL.");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "input", "Enter a repository URL.");
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        throw new HttpError(413, "input", "The import request is too large.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    if (
      value &&
      typeof value === "object" &&
      "url" in value &&
      typeof value.url === "string"
    )
      return value.url;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  } finally {
    reader.releaseLock();
  }
  throw new HttpError(400, "input", "Enter a repository URL.");
}
