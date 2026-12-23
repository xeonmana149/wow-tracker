"use client";

import { useState, useSyncExternalStore } from "react";
import { addToList, onListChange, parseState, pickList, readRaw, type ListEntry } from "./shoppingStore";

// Adds to the list that's open on the Shopping lists page. With `pick`, a
// menu to choose another shows when there's more than one.
export default function AddToList({ kind, id, label = "Add to shopping list", pick }: { kind: ListEntry["kind"]; id: number; label?: string; pick?: boolean }) {
  const [added, setAdded] = useState<{ n: number; to: string } | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          addToList(kind, id, 1);
          const s = parseState(readRaw());
          const l = s.lists.find((x) => x.id === s.active);
          const to = s.lists.length > 1 && l ? ` to ${l.name}` : "";
          if (l && !l.items.some((e) => e.kind === kind && e.id === id)) return setAdded({ n: 0, to });
          setAdded((a) => ({ n: a && a.to === to ? a.n + 1 : 1, to }));
        }}
        className="rounded border border-neutral-600 px-2 py-0.5 text-xs text-gray-300 hover:border-amber-500/60 hover:text-amber-200"
      >
        {added ? (added.n ? `Added${added.to} (${added.n})` : "That list is full") : label}
      </button>
      {pick && <Pick />}
    </span>
  );
}

function Pick() {
  const raw = useSyncExternalStore(onListChange, readRaw, () => "");
  const s = parseState(raw);
  if (s.lists.length < 2) return null;
  return (
    <select aria-label="Which shopping list" value={s.active} onChange={(e) => pickList(e.target.value)} className="max-w-40 rounded border border-neutral-700 bg-neutral-900 px-1 py-0.5 text-xs text-gray-200">
      {s.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  );
}
