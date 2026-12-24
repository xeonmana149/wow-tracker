"use client";

import { useSyncExternalStore } from "react";

// Pinned menu pages, recently viewed pages and recent searches. Kept in this
// browser only, never sent to the site.

export type Spot = { href: string; label: string; kind?: string };

const listeners = new Set<() => void>();
const unsaved = new Map<string, string>(); // used when storage is blocked

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

function store<T>(name: string, clean: (raw: unknown) => T | null, start: T) {
  let had: { raw: string | null; value: T } = { raw: null, value: start };
  const get = (): T => {
    let raw: string | null = unsaved.get(name) ?? null;
    try { raw = localStorage.getItem(name) ?? raw; } catch { /* storage is blocked */ }
    if (raw === had.raw) return had.value;
    let value: T | null = null;
    try { value = raw ? clean(JSON.parse(raw)) : null; } catch { /* not ours */ }
    had = { raw, value: value ?? start };
    return had.value;
  };
  const set = (value: T) => {
    const raw = JSON.stringify(value);
    unsaved.set(name, raw);
    try { localStorage.setItem(name, raw); } catch { /* private window */ }
    listeners.forEach((l) => l());
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get, () => start) };
}

const isText = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length < 300;
function spots(raw: unknown): Spot[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.flatMap((x) =>
    isText(x?.href) && /^\/(?![/\\])/.test(x.href) && isText(x?.label) ? [{ href: x.href, label: x.label, ...(isText(x.kind) ? { kind: x.kind } : {}) }] : []
  );
}

export const MAX_PINS = 8;
export const pins = store<Spot[]>("wft-pins", (r) => spots(r)?.slice(0, MAX_PINS) ?? null, [
  { href: "/runs", label: "Performance" },
  { href: "/auction", label: "Auction House" },
  { href: "/farming", label: "Farming" },
]);
export function togglePin(p: Spot) {
  const now = pins.get();
  if (now.some((x) => x.href === p.href)) pins.set(now.filter((x) => x.href !== p.href));
  else if (now.length < MAX_PINS) pins.set([...now, { href: p.href, label: p.label }]);
}

export const viewed = store<Spot[]>("wft-viewed", spots, []);
export function noteView(v: Spot) {
  viewed.set([v, ...viewed.get().filter((x) => x.href !== v.href)].slice(0, 12));
}

export const searches = store<string[]>("wft-searches", (r) => (Array.isArray(r) ? r.filter(isText) : null), []);
export function noteSearch(q: string) {
  if (q.length < 2 || q.length > 80) return;
  searches.set([q, ...searches.get().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 5));
}

export function forgetRecent() {
  viewed.set([]);
  searches.set([]);
}
