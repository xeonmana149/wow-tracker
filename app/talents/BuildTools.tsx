"use client";

import { useState } from "react";
import type { BuildHistory } from "./useBuildHistory";

const BTN = "rounded bg-neutral-700 px-3 py-1.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40";

// Undo, redo, the add/remove switch (a phone has no right-click) and the link
export default function BuildTools({
  history,
  canEdit,
  removing,
  onRemoving,
  path,
}: {
  history: BuildHistory;
  canEdit: boolean;
  removing: boolean;
  onRemoving: (on: boolean) => void;
  path: string; // the build's own page
}) {
  // The path that was copied, so the note goes once the build changes
  const [copied, setCopied] = useState<{ path: string; ok: boolean } | null>(null);
  const said = copied?.path === path ? copied : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      setCopied({ path, ok: true });
    } catch {
      setCopied({ path, ok: false });
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {canEdit && (
        <>
          <button type="button" onClick={history.undo} disabled={!history.canUndo} title="Ctrl+Z" className={BTN}>
            Undo
          </button>
          <button type="button" onClick={history.redo} disabled={!history.canRedo} title="Ctrl+Y" className={BTN}>
            Redo
          </button>
          <div className="flex overflow-hidden rounded border border-neutral-700 text-sm" role="group" aria-label="What a tap does">
            {[false, true].map((r) => (
              <button
                key={String(r)}
                type="button"
                aria-pressed={removing === r}
                onClick={() => onRemoving(r)}
                className={`px-3 py-1.5 ${removing === r ? "bg-blue-600 text-white" : "bg-neutral-800 text-gray-300"}`}
              >
                {r ? "Remove points" : "Add points"}
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" onClick={copy} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white sm:ml-auto">
        Copy link to this build
      </button>
      <span role="status" className="text-sm text-gray-300">
        {said?.ok ? "Link copied" : ""}
      </span>
      {said && !said.ok && (
        <input
          readOnly
          aria-label="Link to this build"
          value={window.location.origin + path}
          onFocus={(e) => e.target.select()}
          className="w-full rounded bg-white p-2 text-sm text-black"
        />
      )}
    </div>
  );
}
