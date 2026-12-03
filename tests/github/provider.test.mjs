import assert from "node:assert/strict";
import test from "node:test";
import {
  GitHubError,
  MAX_BLOB_BYTES,
  readTextBlob,
  readTree,
  repoName,
  resolveRepository,
} from "@unfold/github";
import recorded from "./recording.json" with { type: "json" };

const { metadata, commit, root, docs, ref } = recorded;
const api = "https://api.github.com/repos/";
const prefix = metadata.full_name;
const treePath = `${prefix}/git/trees/`;
const signal = new AbortController().signal;
const code = (expected) => (error) =>
  error instanceof GitHubError && error.code === expected;
const readme = root.tree[0];
const file = { ...readme, kind: "file" };

// Every network call has an expected destination and response; unused steps also fail the test.
function replay(t, steps) {
  const pending = [...steps];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const next = pending.shift();
    assert.ok(next, "Unexpected provider request");
    const [path, result] = next;
    assert.equal(url, api + path);
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(
      options.headers.Accept,
      path.includes("/git/blobs/")
        ? "application/vnd.github.raw+json"
        : "application/vnd.github+json",
    );
    return result instanceof Response ? result : Response.json(result);
  });
  t.after(() => assert.equal(pending.length, 0, "Missing provider requests"));
}

test("validates public GitHub root URLs before doing any I/O", async (t) => {
  replay(t, []);
  assert.equal(repoName(" https://github.com/GitDaksh/unfold.git/ "), prefix);
  for (const url of [
    "http://github.com/a/b",
    "https://github.com.example/a/b",
    "https://a@github.com/a/b",
    "https://github.com:443/a/b",
    "https://github.com/a/b/tree/main",
    "https://github.com/a/..",
    "https://github.com/a/b?q=1",
    "https://github.com/a/%2e%2e",
    "https://github.com/a/b#f",
  ])
    await assert.rejects(resolveRepository(url, signal), code("input"));
});

test("keeps the numeric identity and uses validated canonical metadata for a branch with slashes", async (t) => {
  replay(t, [
    ["gitdaksh/unfold", { ...metadata, default_branch: "release/v1" }],
    [prefix + "/git/ref/heads/release/v1", ref],
  ]);
  assert.deepEqual(
    await resolveRepository("https://github.com/gitdaksh/unfold", signal),
    {
      id: metadata.id,
      name: prefix,
      branch: "release/v1",
      sha: ref.object.sha,
    },
  );
});

test("rejects unsafe metadata and inconsistent ref types at the provider boundary", async (t) => {
  for (const meta of [
    { full_name: "../outside" },
    { default_branch: "../../other" },
    { id: -1 },
  ]) {
    await t.test(JSON.stringify(meta), async (st) => {
      replay(st, [[prefix, { ...metadata, ...meta }]]);
      await assert.rejects(
        resolveRepository("https://github.com/" + prefix, signal),
        code("response"),
      );
    });
  }
  replay(t, [
    [prefix, metadata],
    [prefix + "/git/ref/heads/main", { object: { type: "tree", sha: commit } }],
  ]);
  await assert.rejects(
    resolveRepository("https://github.com/" + prefix, signal),
    code("response"),
  );
});

test("rebuilds a truncated tree from immutable directories, discarding the recursive prefix", async (t) => {
  replay(t, [
    [
      treePath + commit + "?recursive=1",
      { ...root, truncated: true, tree: [readme] },
    ],
    [treePath + root.sha, root],
    [treePath + docs.sha, docs],
  ]);
  const data = await readTree(prefix, commit, signal);
  assert.equal(data.limit, null);
  assert.deepEqual(
    data.entries.map((e) => [e.path, e.sha]),
    [
      ["README.md", readme.sha],
      ["docs", docs.sha],
      ["docs/product.md", docs.tree[0].sha],
    ],
  );
});

test("recovers an oversized recursive response and marks incomplete individual directories", async (t) => {
  replay(t, [
    [
      treePath + commit + "?recursive=1",
      new Response(new Uint8Array(4 * 1024 * 1024 + 1)),
    ],
    [treePath + commit, root],
    [treePath + docs.sha, { ...docs, truncated: true }],
  ]);
  assert.equal(
    (await readTree(prefix, commit, signal)).limit,
    "provider-truncation",
  );
});

test("bounds directory recovery and preserves file, link and submodule distinctions", async (t) => {
  const folders = Array.from({ length: 16 }, (_, i) => ({
    ...root.tree[1],
    path: "dir" + i,
  }));
  const items = [
    { ...readme, path: "link", mode: "120000" },
    { path: "vendor", sha: commit, mode: "160000", type: "commit" },
    ...folders,
  ];
  replay(t, [
    [treePath + commit + "?recursive=1", { ...root, truncated: true }],
    [treePath + root.sha, { ...root, tree: items }],
    ...folders.slice(1).map(() => [treePath + docs.sha, docs]),
  ]);
  const result = await readTree(prefix, commit, signal);
  assert.equal(result.limit, "directory-limit");
  assert.equal(result.entries[0].kind, "symlink");
  assert.equal(result.entries[1].kind, "submodule");
  assert.equal(result.entries.at(-1).path, "dir14/product.md");
});

test("rejects invalid provider paths before passing entries to the explorer", async (t) => {
  replay(t, [
    [
      treePath + commit + "?recursive=1",
      { ...root, tree: [{ ...readme, path: "../README.md" }] },
    ],
  ]);
  await assert.rejects(readTree(prefix, commit, signal), code("response"));
});

test("bounds retry attempts and never retries ahead of provider guidance", async (t) => {
  const path = treePath + commit + "?recursive=1";
  const retry = () =>
    new Response(null, { status: 503, headers: { "retry-after": "0" } });
  replay(t, [
    [path, retry()],
    [path, root],
    [path, retry()],
    [path, retry()],
    [
      path,
      new Response(null, { status: 503, headers: { "retry-after": "120" } }),
    ],
  ]);
  assert.equal((await readTree(prefix, commit, signal)).entries.length, 2);
  await assert.rejects(readTree(prefix, commit, signal), code("upstream"));
  await assert.rejects(
    readTree(prefix, commit, signal),
    (error) => code("upstream")(error) && error.retryAt > Date.now(),
  );
});

test("maps private, deleted, empty, throttled and aborted reads", async (t) => {
  const reset = Math.ceil(Date.now() / 1000) + 90;
  replay(t, [
    [prefix, { ...metadata, private: true }],
    ...[401, 403, 404, 409, 429].map((status) => [
      prefix,
      new Response(null, { status }),
    ]),
    [
      prefix,
      new Response('{"message":"secondary rate limit"}', { status: 403 }),
    ],
    [
      prefix,
      new Response(null, {
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(reset),
        },
      }),
    ],
  ]);
  for (const expected of [
    "unavailable",
    "unavailable",
    "unavailable",
    "unavailable",
    "empty",
    "quota",
    "quota",
  ])
    await assert.rejects(
      resolveRepository("https://github.com/" + prefix, signal),
      code(expected),
    );
  await assert.rejects(
    resolveRepository("https://github.com/" + prefix, signal),
    (error) => code("quota")(error) && error.retryAt === reset * 1000,
  );
  await assert.rejects(readTree(prefix, commit, AbortSignal.abort()), {
    name: "AbortError",
  });
});

test("reads a raw immutable blob and bounds the actual bytes, encoding and expected size", async (t) => {
  const path = prefix + "/git/blobs/" + file.sha;
  replay(t, [
    [path, new Response("π")],
    [path, new Response(Uint8Array.of(255))],
    [path, new Response(Uint8Array.of(0))],
    [path, new Response("extra")],
    [path, new Response(new Uint8Array(MAX_BLOB_BYTES + 1))],
  ]);
  assert.equal(await readTextBlob(prefix, { ...file, size: 2 }, signal), "π");
  for (const expected of ["encoding", "encoding", "response", "limit"])
    await assert.rejects(
      readTextBlob(prefix, { ...file, size: 1 }, signal),
      code(expected),
    );
  await assert.rejects(
    readTextBlob(prefix, { ...file, size: MAX_BLOB_BYTES + 1 }, signal),
    code("limit"),
  );
  await assert.rejects(
    readTextBlob(prefix, { ...file, kind: "symlink" }, signal),
    code("input"),
  );
});
