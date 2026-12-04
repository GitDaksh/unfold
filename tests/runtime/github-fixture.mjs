// Test-process preload. Keep the production adapter's URL, parsing and stream limits in the path.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const original = globalThis.fetch;
const sha = "a".repeat(40);
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== "https://api.github.com") return original(input, options);
  const repo = "/repos/unfold-test/library";
  if (url.pathname === repo) {
    while (
      process.env.IMPORT_TEST_WORKER &&
      existsSync(join(process.env.IMPORT_TEST_DIR, "hold-visibility"))
    )
      await delay(30, undefined, { signal: options.signal });
    if (existsSync(join(process.env.IMPORT_TEST_DIR, "deny")))
      return Response.json({}, { status: 404 });
    return Response.json({
      id: 73,
      private: false,
      full_name: "unfold-test/library",
      default_branch: "main",
    });
  }
  if (url.pathname === repo + "/git/ref/heads/main")
    return Response.json({ object: { type: "commit", sha } });
  if (
    url.pathname === repo + "/git/trees/" + sha &&
    url.search === "?recursive=1"
  ) {
    while (existsSync(join(process.env.IMPORT_TEST_DIR, "hold")))
      await delay(30, undefined, { signal: options.signal });
    return Response.json({
      sha,
      truncated: false,
      tree: [
        {
          path: "lib.ts",
          type: "blob",
          mode: "100644",
          size: 24,
          sha: "b".repeat(40),
        },
      ],
    });
  }
  throw Error("Unexpected GitHub request in the import fixture");
};
