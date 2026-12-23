"use client";

import { useCallback, useEffect, useState } from "react";
import type { Ranks } from "../../lib/talents";

type History = { past: Ranks[]; now: Ranks; future: Ranks[] };

// A build being edited, with undo and redo. `before` is what the first Undo
// goes back to when the build came from a link.
export function useBuildHistory(start: Ranks, before?: Ranks) {
  const [h, setH] = useState<History>({ past: before ? [before] : [], now: start, future: [] });

  const set = useCallback((next: Ranks) => setH((p) => ({ past: [...p.past, p.now].slice(-200), now: next, future: [] })), []);
  const reset = useCallback((next: Ranks) => setH({ past: [], now: next, future: [] }), []);
  const undo = useCallback(
    () => setH((p) => (p.past.length ? { past: p.past.slice(0, -1), now: p.past[p.past.length - 1], future: [p.now, ...p.future] } : p)),
    []
  );
  const redo = useCallback(
    () => setH((p) => (p.future.length ? { past: [...p.past, p.now], now: p.future[0], future: p.future.slice(1) } : p)),
    []
  );
  return { ranks: h.now, set, reset, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}

export type BuildHistory = ReturnType<typeof useBuildHistory>;

// Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z, for the build on screen
export function useUndoKeys(on: boolean, undo: () => void, redo: () => void) {
  useEffect(() => {
    if (!on) return;
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo();
      else undo();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, undo, redo]);
}
