// Opt-in network smoke. Log only public identifiers and outcomes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readTextBlob, readTree, resolveRepository } from "@unfold/github";

const signal = AbortSignal.timeout(30_000);
const repo = await resolveRepository(
  "https://github.com/GitDaksh/unfold",
  signal,
);
assert.equal(repo.id, 1479504521);
const pinned = "c4ac842181e2e12f72d9daf8395085146a55e646";
const inventory = await readTree(repo.name, pinned, signal);
assert.equal(inventory.limit, null);
const readme = inventory.entries.find((entry) => entry.path === "README.md");
assert.equal(readme?.kind, "file");
const text = await readTextBlob(repo.name, readme, signal);
const digest = createHash("sha1")
  .update(`blob ${Buffer.byteLength(text)}\0`)
  .update(text)
  .digest("hex");
assert.equal(digest, readme.sha);
console.log(
  `Public repository ${repo.id}; default commit ${repo.sha}; verified README ${digest} at ${pinned}.`,
);
