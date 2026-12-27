"use client";

import { useSyncExternalStore } from "react";

// Which dashboard widgets show and in what order, kept in this browser
export const WIDGETS = [
  { id: "tonight", name: "Tonight", wide: true },
  { id: "goals", name: "Current goals", wide: false },
  { id: "sets", name: "Gear sets", wide: false },
  { id: "friends", name: "Friends", wide: false },
  { id: "runs", name: "Recent runs", wide: false },
  { id: "market", name: "Market opportunities", wide: false },
  { id: "achievements", name: "Recent achievements", wide: false },
  { id: "characters", name: "My characters", wide: true },
] as const;
export type WidgetId = (typeof WIDGETS)[number]["id"];
export type Layout = { order: WidgetId[]; hidden: WidgetId[] };

const KEY = "wft-dashboard";
const START: Layout = { order: WIDGETS.map((w) => w.id), hidden: [] };
let now: Layout | null = null;
const watchers = new Set<() => void>();

function read(): Layout {
  if (now) return now;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Layout> | null;
    const known = (l: unknown) => (Array.isArray(l) ? [...new Set(l)].filter((x): x is WidgetId => START.order.includes(x)) : []);
    const order = known(raw?.order);
    // A widget added since this was saved goes on the end
    now = { order: [...order, ...START.order.filter((x) => !order.includes(x))], hidden: known(raw?.hidden) };
  } catch {
    now = START;
  }
  return now;
}
function save(l: Layout) {
  now = l;
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    // private window: lasts until the page is reloaded
  }
  for (const w of watchers) w();
}

export const hide = (id: WidgetId, off: boolean) => {
  const l = read();
  save({ ...l, hidden: off ? [...l.hidden.filter((x) => x !== id), id] : l.hidden.filter((x) => x !== id) });
};
// One place up or down among the ones that show
export function move(id: WidgetId, by: -1 | 1) {
  const l = read();
  const seen = l.order.filter((x) => !l.hidden.includes(x));
  const other = seen[seen.indexOf(id) + by];
  if (!other) return;
  save({ ...l, order: l.order.map((x) => (x === id ? other : x === other ? id : x)) });
}
export const reset = () => save(START);

const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
export const useLayout = () => useSyncExternalStore(watch, read, () => START);
