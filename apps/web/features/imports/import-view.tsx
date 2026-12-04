"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../explorer/icons";
import Explorer from "../explorer/explorer";
import type { Snapshot } from "../explorer/repository";

type Progress =
  | {
      state: "queued" | "fetching" | "failed" | "cancelled";
      error: string | null;
      retryAt?: string | null;
      target?: Pick<Snapshot, "name" | "branch" | "sha">;
    }
  | { state: "ready"; snapshot: Snapshot };
type View =
  | Progress
  | { state: "loading" }
  | { state: "error"; message: string };
const titles = {
  loading: "Opening import",
  queued: "Waiting for an indexer",
  fetching: "Reading the file inventory",
  failed: "Import failed",
  cancelled: "Import cancelled",
  error: "Import unavailable",
};

export default function ImportView({ id }: { id: string }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <ImportProgress
      key={attempt}
      id={id}
      retry={() => setAttempt((n) => n + 1)}
    />
  );
}

function ImportProgress({ id, retry }: { id: string; retry: () => void }) {
  const [view, setView] = useState<View>({ state: "loading" });
  const [cancelling, setCancelling] = useState(false);
  const poll = useRef<AbortController | null>(null);
  const url = `/api/imports/${encodeURIComponent(id)}`;
  useEffect(() => {
    const controller = new AbortController();
    poll.current = controller;
    let timer: ReturnType<typeof setTimeout>;
    let interval = 800;
    async function refresh() {
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Could not read the import.");
        if (controller.signal.aborted) return;
        setView(data);
        if (data.state === "queued" || data.state === "fetching") {
          timer = setTimeout(refresh, interval);
          interval = Math.min(5000, interval * 1.5);
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setView({
            state: "error",
            message:
              error instanceof Error
                ? error.message
                : "Could not read the import.",
          });
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url]);
  async function cancel() {
    poll.current?.abort();
    setCancelling(true);
    try {
      const response = await fetch(url, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Could not cancel this import.");
      setView(data);
    } catch (error) {
      setView({
        state: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not cancel this import.",
      });
    } finally {
      setCancelling(false);
    }
  }
  if (view.state === "ready")
    return <Explorer example={view.snapshot} durable imported />;
  return (
    <main className="workspace import-status">
      <div className="import-brand">
        <i className="brand-symbol" aria-hidden="true">
          <b />
          <b />
          <b />
        </i>
        <span>Unfold</span>
      </div>
      <section className="import-card">
        {"target" in view && view.target && (
          <div className="import-target">
            <span className="icon-well violet">
              <Icon name="repo" size={20} />
            </span>
            <div>
              <strong>{view.target.name}</strong>
              <div className="repo-meta">
                <span>
                  <Icon name="branch" size={13} />
                  {view.target.branch}
                </span>
                <a
                  href={`https://github.com/${view.target.name}/tree/${view.target.sha}`}
                >
                  <Icon name="commit" size={13} />
                  {view.target.sha.slice(0, 7)}
                </a>
              </div>
            </div>
          </div>
        )}
        <h1 aria-live="polite">
          {view.state === "queued" && view.retryAt
            ? "Waiting to retry"
            : titles[view.state]}
        </h1>
        {view.state === "error" && <p role="alert">{view.message}</p>}
        {view.state === "failed" && (
          <p>
            {view.error === "unavailable"
              ? "The repository is no longer accessible."
              : `The indexer could not finish this inventory (${view.error ?? "unknown"}).`}{" "}
            Open the repository again to start a new import.
          </p>
        )}
        {view.state === "queued" && view.retryAt && (
          <p>
            Next attempt after {new Date(view.retryAt).toLocaleTimeString()}.
          </p>
        )}
        {(view.state === "queued" || view.state === "fetching") && (
          <p>
            You can return to this page in the same browser to check progress.
          </p>
        )}
        <div className="inspector-actions">
          {(view.state === "queued" || view.state === "fetching") && (
            <button
              className="secondary"
              type="button"
              disabled={cancelling}
              onClick={cancel}
            >
              Cancel import
            </button>
          )}
          {view.state === "error" && (
            <button className="secondary" type="button" onClick={retry}>
              Check again
            </button>
          )}
          <a href="/" className="source-link">
            Return to explorer
          </a>
        </div>
      </section>
    </main>
  );
}
