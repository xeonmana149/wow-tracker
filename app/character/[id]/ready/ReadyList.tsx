"use client";

import { useSyncExternalStore } from "react";
import type { ReadyGroup, ReadyItem } from "../../../../lib/raidReady";
import { ItemLink, Money, Panel } from "../../../auction/ui";
import AddList from "../../../plans/AddList";

const EVENT = "raid-ready";
const watch = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
};

// Ticks are kept in this browser only
export default function ReadyList({ id, name, groups }: { id: string; name: string; groups: ReadyGroup[] }) {
  const store = `raid-ready-${id}`;
  const raw = useSyncExternalStore(watch, () => { try { return localStorage.getItem(store) ?? ""; } catch { return ""; } }, () => "");
  const have = new Set(raw.split(",").filter(Boolean));
  const save = (next: Set<string>) => {
    try { localStorage.setItem(store, [...next].join(",")); } catch { /* storage is off */ }
    window.dispatchEvent(new Event(EVENT));
  };
  const all = groups.flatMap((g) => g.items);
  const ready = all.filter((i) => have.has(i.key)).length;
  // One flask and one weapon stone are enough: the most used stands for the group
  const needed = groups.flatMap((g) => (g.title === "Flask" || g.title === "Weapon" ? (g.items.some((i) => have.has(i.key)) ? [] : g.items.slice(0, 1)) : g.items.filter((i) => !have.has(i.key))));
  const cost = needed.reduce((n, i) => n + (i.cost ?? 0), 0);
  const bound = needed.filter((i) => i.how === "bound").length;
  const none = needed.filter((i) => i.how !== "bound" && i.cost === null).length;

  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg font-bold">Consumables</h2>
        <span className="text-sm text-gray-400" aria-live="polite">{ready} of {all.length} ticked</span>
        {ready > 0 && <button type="button" onClick={() => save(new Set())} className="tab-btn">Clear ticks</button>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {cost > 0 && <span>About <Money c={cost} /> for what isn&apos;t ticked{none > 0 && <span className="text-amber-300">, plus {none} not for sale</span>}{bound > 0 && <span className="text-gray-400">, plus {bound} to earn yourself</span>}</span>}
        <AddList key={raw} name={`${name} raid`.slice(0, 40)} items={needed.flatMap((i) => i.entry ?? [])} />
      </div>
      {groups.map((g) => (
        <div key={g.title} className="mt-5">
          <h3 className="font-semibold text-amber-200">{g.title}</h3>
          {g.note && <p className="text-xs text-gray-400">{g.note}</p>}
          <ul className="mt-1">{g.items.map((i) => <Line key={i.key} i={i} on={have.has(i.key)} toggle={() => { const n = new Set(have); if (!n.delete(i.key)) n.add(i.key); save(n); }} />)}</ul>
        </div>
      ))}
    </Panel>
  );
}

function Line({ i, on, toggle }: { i: ReadyItem; on: boolean; toggle: () => void }) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-neutral-800 py-2">
      <input type="checkbox" checked={on} onChange={toggle} aria-label={`Have ${i.name}`} className="mt-1.5 h-4 w-4 accent-amber-500" />
      <div className="min-w-0 flex-1 basis-56">
        <ItemLink row={i} size={24} />
        <p className="text-xs text-gray-400">{i.use}</p>
      </div>
      <div className="w-44 text-sm">
        <p><b className="tabular-nums">{i.share}%</b> <span className="text-xs text-gray-400">had it on</span></p>
        <p className="text-xs text-gray-400">
          {i.how === "bound" ? "Soulbound: earn it yourself" : i.cost === null ? `Bring ${i.need}, not enough for sale` : <>Bring {i.need}: <Money c={i.cost} /></>}
          {i.how === "craft" && ` if ${i.makers[0]} makes ${i.need === 1 ? "it" : "them"}`}
        </p>
      </div>
    </li>
  );
}
