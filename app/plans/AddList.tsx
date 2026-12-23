"use client";

import Link from "next/link";
import { useState } from "react";
import { addEntry, createList, type ListEntry } from "../../lib/shoppingLists";
import { changeLists, newId, parseState, readRaw } from "../auction/shoppingStore";

// Makes a new shopping list with everything on the plan
export default function AddList({ name, items, label = "Make a shopping list" }: { name: string; items: ListEntry[]; label?: string }) {
  const [said, setSaid] = useState<"done" | "full" | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-3 text-sm">
      <button
        type="button"
        disabled={!items.length}
        onClick={() => {
          const id = newId();
          changeLists((l) => items.reduce((x, e) => (x.some((y) => y.id === id) ? addEntry(id, e.kind, e.id, e.n)(x) : x), createList(id, name)(l)), id);
          setSaid(parseState(readRaw()).lists.some((l) => l.id === id) ? "done" : "full");
        }}
        className="rounded border border-amber-600/70 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-40"
      >
        {label}
      </button>
      <span aria-live="polite">
        {said === "done" && <Link href="/auction/shopping" className="text-amber-300 hover:underline">Added. Open the list</Link>}
        {said === "full" && <span className="text-red-300">You already have the most lists you can. Delete one first.</span>}
      </span>
    </span>
  );
}
