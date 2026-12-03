export type Entry = {
  path: string;
  kind: "folder" | "file" | "submodule" | "symlink";
  size: number;
};
export type Snapshot = {
  name: string;
  branch: string;
  sha: string;
  entries: Entry[];
  partial: boolean;
};

export function repoName(input: string): string {
  const match =
    /^https:\/\/github\.com\/([a-z\d](?:[a-z\d-]*[a-z\d])?)\/([\w.-]+)\/?$/i.exec(
      input.trim(),
    );
  const name = match?.[2]?.replace(/\.git$/i, "");
  if (!match || !name || name === "." || name === "..")
    throw new Error(
      "Enter a GitHub repository URL, such as https://github.com/GitDaksh/unfold.",
    );
  return `${match[1]}/${name}`;
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("GitHub returned an unexpected response. Please retry.");
  return value as Record<string, unknown>;
}

async function get(
  path: string,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.github.com/${path}`, {
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 404)
    throw new Error(
      "Repository unavailable. Check the URL and confirm the repository is public.",
    );
  if (response.status === 409)
    throw new Error("This repository has no commits to explore yet.");
  if (response.status === 429 || response.status === 403) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const when =
      Number.isFinite(reset) && reset > Date.now() / 1000
        ? ` after ${new Date(reset * 1000).toLocaleTimeString()}`
        : " later";
    throw new Error(`GitHub limited this request. Try again${when}.`);
  }
  if (!response.ok || !response.body)
    throw new Error("GitHub could not load this repository. Please retry.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        throw new Error(
          "This repository exceeds the preview’s 4 MiB tree limit. Try a smaller repository.",
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    return object(JSON.parse(text + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}

export async function loadRepository(
  input: string,
  signal: AbortSignal,
): Promise<Snapshot> {
  const id = repoName(input);
  const base = `repos/${id}`;
  const meta = await get(base, signal);
  if (
    meta.private !== false ||
    typeof meta.full_name !== "string" ||
    typeof meta.default_branch !== "string"
  )
    throw new Error("This preview can open public GitHub repositories.");
  const name = repoName(`https://github.com/${meta.full_name}`);
  const branch = meta.default_branch;
  if (meta.size === 0 && !branch)
    throw new Error("This repository has no commits to explore yet.");
  const ref = await get(
    `${base}/git/ref/heads/${branch.split("/").map(encodeURIComponent).join("/")}`,
    signal,
  );
  const sha = object(ref.object).sha;
  if (typeof sha !== "string" || !/^[a-f\d]{40}$/.test(sha))
    throw new Error("GitHub could not resolve the default branch to a commit.");
  const result = await get(`${base}/git/trees/${sha}?recursive=1`, signal);
  if (!Array.isArray(result.tree))
    throw new Error("GitHub returned an unreadable repository tree.");
  const entries = result.tree.slice(0, 2000).map((raw: unknown): Entry => {
    const item = object(raw);
    if (
      typeof item.path !== "string" ||
      item.path.split("/").some((p) => !p || p === "." || p === "..")
    )
      throw new Error("GitHub returned an invalid path.");
    const kind =
      item.type === "tree"
        ? "folder"
        : item.type === "commit"
          ? "submodule"
          : item.mode === "120000"
            ? "symlink"
            : "file";
    if (!["tree", "commit", "blob"].includes(String(item.type)))
      throw new Error("GitHub returned an unknown entry type.");
    return {
      path: item.path,
      kind,
      size: typeof item.size === "number" ? item.size : 0,
    };
  });
  return {
    name,
    branch,
    sha,
    entries,
    partial: result.truncated === true || result.tree.length > entries.length,
  };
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
