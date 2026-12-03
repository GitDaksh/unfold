import {
  resolveRepository,
  readTree,
  type GitEntry,
  type TreeLimit,
} from "@unfold/github";
export type Entry = GitEntry;
export type Snapshot = {
  name: string;
  branch: string;
  sha: string;
  entries: Entry[];
  partial: boolean;
  limit?: TreeLimit | null;
};

export async function loadRepository(
  input: string,
  signal: AbortSignal,
): Promise<Snapshot> {
  const revision = await resolveRepository(input, signal);
  const inventory = await readTree(revision.name, revision.sha, signal);
  return { ...revision, ...inventory, partial: inventory.limit !== null };
}

export function leaf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
export function parent(path: string): string {
  const n = path.lastIndexOf("/");
  return n < 0 ? "" : path.slice(0, n);
}
export function contents(entries: Entry[], path: string): Entry[] {
  return entries
    .filter((e) => parent(e.path) === path)
    .sort(
      (a, b) =>
        Number(b.kind === "folder") - Number(a.kind === "folder") ||
        (a.path < b.path ? -1 : 1),
    );
}
export function within(entries: Entry[], path: string): Entry[] {
  return path ? entries.filter((e) => e.path.startsWith(`${path}/`)) : entries;
}
export function sourceLink(repo: Snapshot, entry?: Entry): string {
  const path = entry?.path.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${repo.name}/${entry && entry.kind !== "folder" ? "blob" : "tree"}/${repo.sha}${path ? `/${path}` : ""}`;
}
export function fileType(path: string): string {
  const file = leaf(path);
  if (file === "Dockerfile") return "Dockerfile";
  if (file === "LICENSE") return "License";
  if (file.startsWith(".") && !file.slice(1).includes(".")) return "Config";
  const ext = file.split(".").slice(1).pop()?.toLowerCase();
  const names: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript",
    js: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    jsx: "JavaScript",
    md: "Markdown",
    yaml: "YAML",
    yml: "YAML",
    json: "JSON",
    css: "CSS",
    sql: "SQL",
    py: "Python",
    rs: "Rust",
    go: "Go",
  };
  return ext ? (names[ext] ?? ext.toUpperCase()) : "Other";
}
