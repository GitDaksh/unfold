import { GitHubError, invalid, json, record, request } from "./transport.ts";

export { GitHubError } from "./transport.ts";
export const MAX_BLOB_BYTES = 1024 * 1024;
const TREE_BYTES = 4 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_DIRECTORIES = 16;
const NAME = /^([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/([\w.-]{1,100})$/i;

function checkedName(value: unknown): string {
  const parts = typeof value === "string" && NAME.exec(value);
  if (!parts || parts[2] === "." || parts[2] === "..") invalid();
  return parts[0];
}

export function repoName(input: string): string {
  const match = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/?$/i.exec(
    input.trim(),
  );
  try {
    return checkedName(match?.[1]?.replace(/\.git$/i, ""));
  } catch {
    throw new GitHubError(
      "input",
      "Enter a GitHub repository URL, such as https://github.com/GitDaksh/unfold.",
    );
  }
}

function objectId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f\d]{40}$/.test(value)) invalid();
  return value;
}

export async function publicRepository(input: string, signal: AbortSignal) {
  const meta = await json(repoName(input), signal);
  if (meta.private !== false)
    throw new GitHubError(
      "unavailable",
      "Repository unavailable. Check the URL and confirm the repository is public.",
    );
  const name = checkedName(meta.full_name);
  const id = meta.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) invalid();
  const branch = meta.default_branch;
  if (!branch && meta.size === 0)
    throw new GitHubError(
      "empty",
      "This repository has no commits to explore yet.",
    );
  if (typeof branch !== "string" || !branch || branch.length > 1024) invalid();
  return { id, name, branch };
}

export async function resolveRepository(input: string, signal: AbortSignal) {
  const { id, name, branch } = await publicRepository(input, signal);
  const segments = branch.split("/");
  if (segments.some((part) => !part || part === "." || part === ".."))
    invalid();
  const ref = await json(
    `${name}/git/ref/heads/${segments.map(encodeURIComponent).join("/")}`,
    signal,
  );
  const target = record(ref.object);
  if (target.type !== "commit") invalid();
  return { id, name, branch, sha: objectId(target.sha) };
}

export type GitEntry = {
  path: string;
  sha: string;
  size: number;
  kind: "file" | "folder" | "submodule" | "symlink";
};
export type TreeLimit =
  | "entry-limit"
  | "directory-limit"
  | "response-limit"
  | "provider-truncation";
type Inventory = { entries: GitEntry[]; limit: TreeLimit | null };

function entry(raw: unknown, prefix: string, recursive: boolean): GitEntry {
  const item = record(raw);
  if (
    typeof item.path !== "string" ||
    (!recursive && item.path.includes("/")) ||
    item.path
      .split("/")
      .some(
        (part) => !part || part === "." || part === ".." || part.includes("\0"),
      )
  )
    invalid();
  const path = prefix ? `${prefix}/${item.path}` : item.path;
  if (path.length > 4096) invalid();
  const mode = item.mode;
  const kind =
    item.type === "tree" && mode === "040000"
      ? "folder"
      : item.type === "commit" && mode === "160000"
        ? "submodule"
        : item.type === "blob" && mode === "120000"
          ? "symlink"
          : item.type === "blob" && (mode === "100644" || mode === "100755")
            ? "file"
            : invalid();
  const size = item.type === "blob" ? item.size : 0;
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0)
    invalid();
  return { path, sha: objectId(item.sha), kind, size };
}

async function tree(path: string, signal: AbortSignal) {
  const data = await json(path, signal, TREE_BYTES);
  if (!Array.isArray(data.tree) || typeof data.truncated !== "boolean")
    invalid();
  return {
    sha: objectId(data.sha),
    items: data.tree as unknown[],
    truncated: data.truncated,
  };
}

export async function readTree(
  name: string,
  sha: string,
  signal: AbortSignal,
): Promise<Inventory> {
  const base = `${checkedName(name)}/git/trees/`;
  const pinned = objectId(sha);
  let root = pinned;
  try {
    const all = await tree(`${base}${pinned}?recursive=1`, signal);
    if (!all.truncated) {
      return {
        entries: all.items
          .slice(0, MAX_ENTRIES)
          .map((item) => entry(item, "", true)),
        limit: all.items.length > MAX_ENTRIES ? "entry-limit" : null,
      };
    }
    root = all.sha;
  } catch (error) {
    if (!(error instanceof GitHubError && error.code === "limit")) throw error;
  }

  // Discard GitHub's incomplete recursive prefix. Traverse each directory by its pinned object ID.
  const directories = [{ path: "", sha: root }];
  const entries: GitEntry[] = [];
  let limit: TreeLimit | null = null;
  for (let i = 0; i < directories.length; i++) {
    if (i === MAX_DIRECTORIES) return { entries, limit: "directory-limit" };
    const dir = directories[i];
    if (!dir) invalid();
    let node: Awaited<ReturnType<typeof tree>>;
    try {
      node = await tree(base + dir.sha, signal);
    } catch (error) {
      if (!(error instanceof GitHubError && error.code === "limit"))
        throw error;
      limit = "response-limit";
      continue;
    }
    if (node.truncated) limit = "provider-truncation";
    for (const item of node.items) {
      if (entries.length === MAX_ENTRIES)
        return { entries, limit: "entry-limit" };
      const next = entry(item, dir.path, false);
      entries.push(next);
      if (next.kind === "folder") directories.push(next);
    }
  }
  return { entries, limit };
}

export async function readTextBlob(
  name: string,
  file: GitEntry,
  signal: AbortSignal,
): Promise<string> {
  if (file.kind !== "file")
    throw new GitHubError("input", "Only regular files can be previewed.");
  if (file.size > MAX_BLOB_BYTES)
    throw new GitHubError(
      "limit",
      "This file exceeds the 1 MiB preview limit.",
    );
  const bytes = await request(
    `${checkedName(name)}/git/blobs/${objectId(file.sha)}`,
    signal,
    MAX_BLOB_BYTES,
    true,
  );
  if (bytes.byteLength !== file.size) invalid();
  try {
    if (!bytes.includes(0))
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    /* Invalid UTF-8 uses the same user-visible outcome as binary content. */
  }
  throw new GitHubError("encoding", "This file has no UTF-8 text preview.");
}
