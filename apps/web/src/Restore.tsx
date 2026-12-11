/* Hallmark · component critique: P4 H4 E4 S5 R5 V4 · existing settings controls */
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { z } from "zod";
import {
  restoreInput,
  type RestoreResult,
} from "../../../packages/core/restore";
import { useText } from "./text";

type RestoreOutcome = RestoreResult & { refreshFailed?: true };

export function Restore({
  busy,
  restore,
}: {
  busy: boolean;
  restore: (data: z.infer<typeof restoreInput>) => Promise<RestoreOutcome>;
}) {
  const tx = useText();
  const fileInput = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const returnToFile = useRef(false);
  const submitting = useRef(false);
  const [preview, setPreview] = useState<z.infer<typeof restoreInput> | null>(
      null,
    ),
    [error, setError] = useState(""),
    [result, setResult] = useState<RestoreOutcome | null>(null);
  useLayoutEffect(() => {
    if (returnToFile.current && !busy && !preview) {
      returnToFile.current = false;
      if (document.activeElement === document.body) fileInput.current?.focus();
    }
  }, [busy, preview]);
  return (
    <section aria-label={tx("Restore records")}>
      <h3>{tx("Restore missing records")}</h3>
      <p className="small muted">
        {tx(
          "Choose a JSON export from UniLens or htwr-gobbler. Existing records are kept unchanged. Missing dates return as needing review; disconnected calendars must be reconnected. Passwords, recovery keys and feed credentials are not restored.",
        )}
      </p>
      <p className="small muted">
        {tx(
          "This restores records into your current account only and does not include PDF files. To restore a full desktop backup with accounts and PDFs, choose a backup folder during first-run setup.",
        )}
      </p>
      <label>
        {tx("Workspace export file")}
        <input
          type="file"
          ref={fileInput}
          accept=".json,application/json"
          disabled={busy}
          aria-invalid={Boolean(error && !preview)}
          aria-describedby={error && !preview ? errorId : undefined}
          onChange={async (e) => {
            setPreview(null);
            setError("");
            setResult(null);
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 2_000_000)
                throw new Error("Choose a file under 2 MB.");
              const text = await file.text();
              if (fileInput.current?.files?.[0] !== file) return;
              const parsed = restoreInput.safeParse(JSON.parse(text));
              if (!parsed.success)
                throw new Error("Choose a valid workspace export file.");
              setPreview(parsed.data);
            } catch (e) {
              if (fileInput.current?.files?.[0] !== file) return;
              setError(
                e instanceof SyntaxError
                  ? "Choose a valid workspace export file."
                  : (e as Error).message,
              );
            }
          }}
        />
      </label>
      {preview && (
        <div>
          <p role="status">
            {tx(
              "Preview: {0} courses, {1} items, {2} actions and {3} calendar sources.",
              preview.courses.length,
              preview.items.length,
              preview.actions.length,
              preview.sources.length,
            )}
          </p>
          <button
            className="secondary"
            aria-disabled={busy}
            onClick={async (event) => {
              if (busy || submitting.current) return;
              const trigger = event.currentTarget;
              submitting.current = true;
              setError("");
              setResult(null);
              try {
                const result = await restore(preview);
                returnToFile.current = document.activeElement === trigger;
                setPreview(null);
                if (fileInput.current) fileInput.current.value = "";
                setResult(result);
              } catch {
                setError(
                  "Restore failed. Your existing records were retained. Try again after checking the file and connection.",
                );
              } finally { submitting.current = false; }
            }}
          >
            {busy ? tx("Saving…") : tx("Restore missing records")}
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              fileInput.current?.focus();
              setError("");
              setPreview(null);
              if (fileInput.current) fileInput.current.value = "";
            }}
          >
            {tx("Cancel")}
          </button>
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="alert error">
          {tx(error)}
        </p>
      )}
      {result?.refreshFailed && (
        <p role="alert" className="alert error">
          {tx("The request succeeded, but the workspace could not refresh. Reload to see the latest records.")}
        </p>
      )}
      {result && (
        <p role="status">
          {tx(
            "Restored {0} courses, {1} items, {2} actions and {3} sources. Skipped {4} existing records.",
            result.added.courses,
            result.added.items,
            result.added.actions,
            result.added.sources,
            result.skipped,
          )}
        </p>
      )}
    </section>
  );
}
