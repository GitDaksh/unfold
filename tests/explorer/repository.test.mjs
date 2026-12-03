import assert from "node:assert/strict";
import test from "node:test";
import {
  contents,
  loadRepository,
  sourceLink,
} from "../../apps/web/features/explorer/repository.ts";

const sha = "a".repeat(40);
const signal = new AbortController().signal;

test("resolves a branch once and fetches a bounded tree at the exact commit", async (t) => {
  const addresses = [];
  const entries = Array.from({ length: 2005 }, (_, i) => ({
    path: `file${i}.ts`,
    type: "blob",
    size: 10,
    mode: "100644",
    sha,
  }));
  const payloads = [
    {
      id: 1,
      private: false,
      full_name: "org/repo",
      default_branch: "release/v1",
    },
    { object: { sha, type: "commit" } },
    { sha, tree: entries, truncated: false },
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    addresses.push(url);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return Response.json(payloads.shift());
  });
  const repo = await loadRepository("https://github.com/org/repo", signal);
  assert.deepEqual(addresses, [
    "https://api.github.com/repos/org/repo",
    "https://api.github.com/repos/org/repo/git/ref/heads/release/v1",
    `https://api.github.com/repos/org/repo/git/trees/${sha}?recursive=1`,
  ]);
  assert.equal(repo.partial, true);
  assert.equal(repo.limit, "entry-limit");
  assert.equal(repo.entries.length, 2000);
  assert.equal(
    sourceLink(repo, { kind: "file", path: "src/a #%.ts", size: 2 }),
    `https://github.com/org/repo/blob/${sha}/src/a%20%23%25.ts`,
  );
});

test("map neighbors are immediate children with folder-first ordering", () => {
  const entries = [
    { path: "apps/a.ts", kind: "file", size: 2 },
    { path: "apps", kind: "folder", size: 0 },
    { path: "README.md", kind: "file", size: 4 },
  ];
  assert.deepEqual(
    contents(entries, "").map((e) => e.path),
    ["apps", "README.md"],
  );
  assert.deepEqual(
    contents(entries, "apps").map((e) => e.path),
    ["apps/a.ts"],
  );
});
