import { MAX_BLOB_BYTES, readTextBlob, type GitEntry } from "@unfold/github";
import { useEffect, useRef, useState } from "react";

type Preview =
  | { state: "idle" | "loading" }
  | { state: "ready"; text: string; clipped: boolean }
  | { state: "error"; message: string };

export function SourcePreview({
  name,
  file,
}: {
  name: string;
  file: GitEntry;
}) {
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function open() {
    const controller = new AbortController();
    active.current = controller;
    setPreview({ state: "loading" });
    try {
      const source = await readTextBlob(name, file, controller.signal);
      const lines = source.slice(0, 12_000).split(/\r?\n/);
      const text = lines.slice(0, 40).join("\n");
      if (!controller.signal.aborted)
        setPreview({
          state: "ready",
          text,
          clipped: lines.length > 40 || source.length > 12_000,
        });
    } catch (error) {
      if (!controller.signal.aborted)
        setPreview({
          state: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load this file.",
        });
    }
  }
  const labels = {
    idle: "Preview source",
    loading: "Loading source…",
    error: "Retry preview",
    ready: "Hide source",
  };
  return (
    <section className="source-preview" aria-label="Source preview">
      {file.size > MAX_BLOB_BYTES ? (
        <p>Source preview is available for files up to 1 MiB.</p>
      ) : (
        <>
          <button
            type="button"
            className="secondary"
            aria-expanded={preview.state === "ready"}
            aria-disabled={preview.state === "loading"}
            onClick={() => {
              if (preview.state === "ready") setPreview({ state: "idle" });
              else if (preview.state !== "loading") void open();
            }}
          >
            {labels[preview.state]}
          </button>
          {preview.state === "error" && <p role="alert">{preview.message}</p>}
          {preview.state === "ready" && (
            <>
              {preview.text ? (
                <section
                  className="source-scroll"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard readers need to scroll a bounded source pane in both directions.
                  tabIndex={0}
                  aria-label="File contents"
                >
                  <pre>
                    <code>{preview.text}</code>
                  </pre>
                </section>
              ) : (
                <p>This file is empty.</p>
              )}
              {preview.clipped && (
                <p>Excerpt shown. Open the full file on GitHub.</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
