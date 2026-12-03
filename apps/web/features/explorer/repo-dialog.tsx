import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "./icons";
import { loadRepository, type Snapshot } from "./repository";

export function RepoDialog({
  durable,
  onClose,
  onOpen,
}: {
  durable: boolean;
  onClose: () => void;
  onOpen: (repo: Snapshot) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
    return () => request.current?.abort();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = String(
      new FormData(event.currentTarget).get("repository") ?? "",
    );
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(20000),
    ]);
    setPending(true);
    setError("");
    try {
      if (durable) {
        const response = await fetch("/api/imports", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: input }),
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Could not start the import.");
        if (!controller.signal.aborted)
          window.location.assign(`/imports/${encodeURIComponent(data.id)}`);
        return;
      }
      const repo = await loadRepository(input, signal);
      if (!controller.signal.aborted) onOpen(repo);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          signal.aborted
            ? "GitHub took too long to respond. Please retry."
            : cause instanceof TypeError
              ? "Could not reach GitHub. Check your connection and retry."
              : cause instanceof Error
                ? cause.message
                : "Could not open this repository.",
        );
        setPending(false);
      }
    }
  }
  return (
    <dialog
      ref={dialog}
      className="repo-dialog"
      aria-labelledby="dialog-title"
      onCancel={onClose}
    >
      <div className="dialog-top">
        <span className="icon-well violet">
          <Icon name="repo" size={24} />
        </span>
        <button
          type="button"
          aria-label="Close dialog"
          className="icon-button"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <h2 id="dialog-title">Open repository</h2>
      <p>Explore the current default branch of a public GitHub repository.</p>
      <form onSubmit={submit}>
        <label htmlFor="repo-url">GitHub repository URL</label>
        <input
          type="url"
          id="repo-url"
          name="repository"
          placeholder="https://github.com/owner/repository"
          required
          readOnly={pending}
        />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={pending}>
            {pending ? "Opening…" : "Open repository"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
