// Keep network errors and provider bodies out of the public error contract.
type ErrorCode =
  | "input"
  | "unavailable"
  | "empty"
  | "quota"
  | "upstream"
  | "response"
  | "limit"
  | "encoding"
  | "timeout";

export class GitHubError extends Error {
  readonly code: ErrorCode;
  readonly retryAt: number | undefined;

  constructor(code: ErrorCode, message: string, retryAt?: number) {
    super(message);
    this.name = "GitHubError";
    this.code = code;
    this.retryAt = retryAt;
  }
}

export function invalid(): never {
  throw new GitHubError(
    "response",
    "GitHub returned an unexpected response. Please retry.",
  );
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function retryTime(headers: Headers): number | undefined {
  const after = headers.get("retry-after");
  const reset =
    headers.get("x-ratelimit-remaining") === "0"
      ? headers.get("x-ratelimit-reset")
      : null;
  const times = [
    after &&
      (/^\d+$/.test(after)
        ? Date.now() + Number(after) * 1000
        : Date.parse(after)),
    reset && Number(reset) * 1000,
  ].filter(
    (v): v is number =>
      typeof v === "number" &&
      Number.isFinite(v) &&
      v >= Date.now() &&
      v < 8.64e15,
  );
  return times.length ? Math.max(...times) : undefined;
}

async function body(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.body) invalid();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new GitHubError(
          "limit",
          "The GitHub response exceeds the configured byte limit.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

async function statusError(response: Response): Promise<GitHubError> {
  const { headers, status } = response;
  const retryAt = retryTime(headers);
  let limited =
    status === 429 ||
    (status === 403 &&
      (headers.has("retry-after") ||
        headers.get("x-ratelimit-remaining") === "0"));
  if (status === 403 && !limited && response.body) {
    // GitHub can report secondary throttling with a message and no quota header.
    try {
      limited = /rate limit|abuse detection/i.test(
        new TextDecoder().decode(await body(response, 8192)),
      );
    } catch (error) {
      if (!(error instanceof GitHubError && error.code === "limit"))
        throw error;
    }
  } else {
    await response.body?.cancel();
  }
  if (limited) {
    const when = retryAt ? new Date(retryAt).toLocaleTimeString() : undefined;
    return new GitHubError(
      "quota",
      `GitHub limited this request. Try again ${when ? `after ${when}` : "later"}.`,
      retryAt,
    );
  }
  if ([401, 403, 404, 410].includes(status))
    return new GitHubError(
      "unavailable",
      "Repository unavailable. Check the URL and confirm the repository is public.",
    );
  if (status === 409)
    return new GitHubError(
      "empty",
      "This repository has no commits to explore yet.",
    );
  return new GitHubError(
    "upstream",
    "GitHub could not complete this request. Please retry.",
    retryAt,
  );
}

export async function request(
  path: string,
  signal: AbortSignal,
  limit: number,
  raw = false,
): Promise<Uint8Array> {
  const deadline = AbortSignal.timeout(10_000);
  const active = AbortSignal.any([signal, deadline]);
  try {
    for (let attempt = 0; ; attempt++) {
      active.throwIfAborted();
      const response = await fetch(`https://api.github.com/repos/${path}`, {
        signal: active,
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        headers: {
          Accept: raw
            ? "application/vnd.github.raw+json"
            : "application/vnd.github+json",
        },
      });
      if (response.ok) return await body(response, limit);
      const error = await statusError(response);
      const delay =
        error.retryAt === undefined
          ? 250
          : Math.max(0, error.retryAt - Date.now());
      if (
        attempt > 0 ||
        ![502, 503, 504].includes(response.status) ||
        delay > 1000
      )
        throw error;
      await wait(delay, active);
    }
  } catch (error) {
    signal.throwIfAborted();
    if (deadline.aborted)
      throw new GitHubError(
        "timeout",
        "GitHub took too long to respond. Please retry.",
      );
    if (error instanceof GitHubError) throw error;
    throw new GitHubError(
      "upstream",
      "Could not reach GitHub. Check the repository’s current URL and retry.",
    );
  }
}

export async function json(
  path: string,
  signal: AbortSignal,
  limit = 64 * 1024,
): Promise<Record<string, unknown>> {
  const bytes = await request(path, signal, limit);
  try {
    return record(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
  } catch {
    return invalid();
  }
}
