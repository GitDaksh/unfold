"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FolderMap } from "./folder-map";
import { Icon, type IconName } from "./icons";
import { SourcePreview } from "./source-preview";
import { RepoDialog } from "./repo-dialog";
import {
  contents,
  fileType,
  leaf,
  parent,
  sourceLink,
  within,
  type Snapshot,
} from "./repository";

const PAGE_SIZE = 6;
const limitMessages = {
  "directory-limit": "Reached the 16-directory recovery limit.",
  "entry-limit": "Reached the 2,000-entry limit.",
  "response-limit": "A directory exceeded the 4 MiB response limit.",
  "provider-truncation": "GitHub returned an incomplete directory listing.",
};
function bytes(size: number): string {
  return size < 1024
    ? `${size} B`
    : size < 1024 * 1024
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function Stat({
  label,
  value,
  icon,
  tint,
}: {
  label: string;
  value: number;
  icon: IconName;
  tint: string;
}) {
  return (
    <div className="stat">
      <span className={`icon-well ${tint}`}>
        <Icon name={icon} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value.toLocaleString("en-US")}</strong>
      </div>
    </div>
  );
}

export default function Explorer({ example, durable = false, imported = false }: { example: Snapshot; durable?: boolean; imported?: boolean }) {
  const [repo, setRepo] = useState(example);
  const [isExample, setExample] = useState(!imported);
  const [modal, setModal] = useState(false);
  const [scope, setScope] = useState("");
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<"map" | "list">("map");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const folderHeading = useRef<HTMLHeadingElement>(null);
  const [owner, name] = repo.name.split("/");
  const selectedEntry = repo.entries.find((e) => e.path === selected);
  const folder = !selectedEntry || selectedEntry.kind === "folder";
  const children = useMemo(() => contents(repo.entries, scope), [repo, scope]);
  const matches = useMemo(
    () =>
      query.trim()
        ? repo.entries.filter((e) =>
            e.path.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : children,
    [children, query, repo],
  );
  const list = view === "list" || Boolean(query.trim());
  const perPage = list ? 12 : PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(matches.length / perPage));
  const shown = matches.slice(page * perPage, (page + 1) * perPage);
  const files = repo.entries.filter((e) => e.kind !== "folder");
  const nested = within(repo.entries, selected);
  const selectedFiles = nested.filter((e) => e.kind !== "folder");
  const frequencies = new Map<string, number>();
  for (const file of selectedFiles) {
    const type = fileType(file.path);
    frequencies.set(type, (frequencies.get(type) ?? 0) + 1);
  }
  const types = [...frequencies].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const trail = scope ? scope.split("/") : [];
  function navigate(path: string) {
    setScope(path);
    setSelected(path);
    setPage(0);
    setQuery("");
    folderHeading.current?.focus();
  }
  function changeView(next: "map" | "list") {
    setView(next);
    setPage(0);
    setQuery("");
  }
  function closeDialog() {
    setModal(false);
    openButton.current?.focus();
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !modal
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modal]);
  return (
    <>
      <a className="skip" href="#explorer">
        Skip to explorer
      </a>
      <header className="mast">
        <div className="mast-inner">
          <div className="brand">
            <i className="brand-symbol" aria-hidden="true">
              <b />
              <b />
              <b />
            </i>
            Unfold
          </div>
          <span className="mast-divider" />
          <span className="mast-location">Workspace</span>
          <a className="project-link" href="https://github.com/GitDaksh/unfold">
            <Icon name="github" size={17} />
            <span>GitHub</span>
            <Icon name="external" size={13} />
          </a>
        </div>
      </header>
      <main className="workspace" id="explorer">
        <div className="hero">
          <div>
            <h1>Repository map</h1>
            <p>Explore folders and files at a pinned Git commit.</p>
          </div>
          <button
            type="button"
            className="primary"
            ref={openButton}
            onClick={() => setModal(true)}
          >
            <Icon name="repo" />
            Open repository
          </button>
        </div>
        <section className="repo-band" aria-label="Repository summary">
          <div className="repo-id">
            <span className="repo-emblem">
              <Icon name="repo" size={24} />
            </span>
            <div>
              <div className="repo-title">
                <span>{owner} /</span> <strong>{name}</strong>
              </div>
              <div className="repo-meta">
                <span>
                  <Icon name="branch" size={13} />
                  {repo.branch}
                </span>
                <i />
                <a href={sourceLink(repo)}>
                  <Icon name="commit" size={14} />
                  {repo.sha.slice(0, 7)}
                </a>
              </div>
            </div>
          </div>
          <div className="repo-stats">
            <Stat
              label="Files"
              value={files.length}
              icon="file"
              tint="violet"
            />
            <Stat
              label="Folders"
              value={repo.entries.length - files.length}
              icon="folder"
              tint="mint"
            />
            <Stat
              label="File types"
              value={new Set(files.map((e) => fileType(e.path))).size}
              icon="code"
              tint="peach"
            />
          </div>
        </section>
        {repo.partial && (
          <p className="notice" role="status">
            Partial tree. {repo.limit && limitMessages[repo.limit]} Counts and search cover the available entries.
          </p>
        )}
        <div className="explorer-layout">
          <section className="map-panel" aria-label="Repository structure">
            <div className="panel-toolbar">
              <div className="tabs">
                <button
                  type="button"
                  aria-pressed={!list}
                  onClick={() => changeView("map")}
                >
                  <Icon name="map" size={16} />
                  Folder map
                </button>
                <button
                  type="button"
                  aria-pressed={list}
                  onClick={() => changeView("list")}
                >
                  <Icon name="list" size={16} />
                  File list
                </button>
              </div>
              <div className="search-box">
                <Icon name="search" size={16} />
                <input
                  aria-label="Search all paths"
                  placeholder="Search paths…"
                  value={query}
                  ref={input}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setQuery("");
                      setPage(0);
                    }
                  }}
                />
                {query ? (
                  <button
                    type="button"
                    className="clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      setPage(0);
                      input.current?.focus();
                    }}
                  >
                    <Icon name="close" size={13} />
                  </button>
                ) : (
                  <kbd>⌘/Ctrl K</kbd>
                )}
              </div>
            </div>
            <div className="scope-row">
              <nav aria-label="Folder path">
                <button type="button" onClick={() => navigate("")}>
                  <Icon name="repo" size={14} />
                  {name}
                </button>
                {trail.map((part, i) => (
                  <span key={trail.slice(0, i + 1).join("/")}>
                    <Icon name="chevron" size={11} />
                    <button
                      type="button"
                      onClick={() => navigate(trail.slice(0, i + 1).join("/"))}
                    >
                      {part}
                    </button>
                  </span>
                ))}
              </nav>
              <span className="scope-note">
                {query.trim()
                  ? "All paths"
                  : scope
                    ? "Folder"
                    : "Repository root"}
              </span>
            </div>
            <h2 className="sr" tabIndex={-1} ref={folderHeading}>
              {list ? "File list" : "Folder map"} of {scope || name}
            </h2>
            {list ? (
              <div className="list-field">
                <div className="table-head">
                  <span>{query.trim() ? "Matching paths" : "Path"}</span>
                  <span>Type</span>
                </div>
                {shown.map((e) => (
                  <button
                    type="button"
                    className="path-row"
                    aria-pressed={selected === e.path}
                    key={e.path}
                    onClick={() => setSelected(e.path)}
                  >
                    <span>
                      <Icon
                        name={e.kind === "folder" ? "folder" : "file"}
                        size={17}
                      />
                      {query.trim() ? e.path : leaf(e.path)}
                    </span>
                    <small>
                      {e.kind === "file" ? fileType(e.path) : e.kind}
                    </small>
                  </button>
                ))}
                {!shown.length && (
                  <p className="empty">
                    No paths{" "}
                    {query.trim() ? "match your search." : "in this folder."}
                  </p>
                )}
              </div>
            ) : (
              <div className="diagram">
                <div className="diagram-label">
                  <span className="diamond" /> DIRECTORY STRUCTURE
                </div>
                <FolderMap
                  name={name ?? repo.name}
                  scope={scope}
                  selected={selected}
                  entries={shown}
                  onSelect={setSelected}
                />
                <div className="diagram-foot">
                  <span className="wire-key" />
                  Folder contains entry
                </div>
              </div>
            )}
            <div className="panel-foot">
              <span aria-live="polite">
                {matches.length
                  ? `${page * perPage + 1}–${Math.min(matches.length, (page + 1) * perPage)} of ${matches.length} entries`
                  : "0 entries"}
              </span>
              <div className="pages">
                <button
                  type="button"
                  className="icon-button prev"
                  aria-label="Previous entries"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  <Icon name="chevron" size={15} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Next entries"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  <Icon name="chevron" size={15} />
                </button>
              </div>
            </div>
          </section>
          <aside className="inspector" aria-label="Selection inspector">
            <div className="inspector-head">
              <Icon name="crosshair" size={18} />
              <h2>Inspector</h2>
            </div>
            <div className="inspect-body" aria-live="polite">
              <span className="selected-kind">
                <span className="mark" />
                {selectedEntry ? selectedEntry.kind : "Repository"}
              </span>
              <h3>{leaf(selected) || name}</h3>
              <p className="mono inspect-path">{selected || repo.name}</p>
              {folder ? (
                <>
                  <dl>
                    <div>
                      <dt>Files inside</dt>
                      <dd>{selectedFiles.length}</dd>
                    </div>
                    <div>
                      <dt>Subfolders</dt>
                      <dd>{nested.length - selectedFiles.length}</dd>
                    </div>
                  </dl>
                  {types.length > 0 && (
                    <div className="types">
                      <h4>File composition</h4>
                      <div className="type-bar" aria-hidden="true">
                        {types.map(([type, n], i) => (
                          <i
                            key={type}
                            className={`color-${i % 5}`}
                            style={{ flex: n }}
                          />
                        ))}
                      </div>
                      {types.slice(0, 4).map(([type, n], i) => (
                        <div className="type-item" key={type}>
                          <i className={`color-${i}`} />
                          <span>{type}</span>
                          <b>{n}</b>
                        </div>
                      ))}
                      {types.length > 4 && (
                        <div className="type-item">
                          <span>Other types</span>
                          <b>
                            {types.slice(4).reduce((sum, t) => sum + t[1], 0)}
                          </b>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <dl>
                  <div>
                    <dt>Type</dt>
                    <dd>
                      {selectedEntry.kind === "file"
                        ? fileType(selected)
                        : selectedEntry.kind}
                    </dd>
                  </div>
                  <div>
                    <dt>Size</dt>
                    <dd>{bytes(selectedEntry.size)}</dd>
                  </div>
                  <div>
                    <dt>Commit</dt>
                    <dd className="mono">{repo.sha.slice(0, 7)}</dd>
                  </div>
                </dl>
              )}
              <div className="inspector-actions">
                {folder && selected !== scope ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => navigate(selected)}
                  >
                    <Icon name="folder" size={16} />
                    Explore folder
                  </button>
                ) : !folder && parent(selected) !== scope ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => navigate(parent(selected))}
                  >
                    Show containing folder
                  </button>
                ) : null}
                <a
                  className="source-link"
                  href={sourceLink(repo, selectedEntry)}
                >
                  View on GitHub <Icon name="external" size={14} />
                </a>
              </div>
            </div>
            {selectedEntry?.kind === "file" && (
              <SourcePreview key={JSON.stringify([repo.name, repo.sha, selected])} name={repo.name} file={selectedEntry} />
            )}
          </aside>
        </div>
        <footer>
          <span>
            <i className="dot" />
            {isExample ? "Bundled example" : "Public GitHub snapshot"}
          </span>
          <span className="mono">
            {repo.name} · {repo.sha.slice(0, 7)}
          </span>
        </footer>
      </main>
      {modal && (
        <RepoDialog durable={durable}
          onClose={closeDialog}
          onOpen={(result) => {
            setRepo(result);
            setExample(false);
            setScope("");
            setSelected("");
            setQuery("");
            setPage(0);
            setView("map");
            closeDialog();
          }}
        />
      )}
    </>
  );
}
