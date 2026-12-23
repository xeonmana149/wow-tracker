// Shopping lists by purpose (2026-12-24, from the site review). Shared by the
// browser and the server; nothing here touches storage.

export type ListEntry = { kind: "recipe" | "item"; id: number; n: number };
// have: materials you already own, item id -> how many
export type ShopList = { id: string; name: string; items: ListEntry[]; have: Record<string, number> };
export type SavedLists = { rev: number; lists: ShopList[] };

export const MAX_LISTS = 20;
export const MAX_ENTRIES = 100;
export const MAX_NAME = 40;
export const MAX_COUNT = 1000;
const MAX_HAVE = 100000;

const whole = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.min(max, Math.floor(v)) : 0);
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

export function cleanEntries(raw: unknown): ListEntry[] {
  const out = new Map<string, ListEntry>();
  for (const e of Array.isArray(raw) ? (raw as Partial<ListEntry>[]) : []) {
    const id = whole(e?.id, 1e7);
    const n = whole(e?.n, MAX_COUNT);
    if ((e?.kind !== "recipe" && e?.kind !== "item") || !id || !n) continue;
    if (!out.has(`${e.kind}${id}`)) out.set(`${e.kind}${id}`, { kind: e.kind, id, n });
  }
  return [...out.values()].slice(0, MAX_ENTRIES);
}

export function cleanHave(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw).slice(0, 500)) if (whole(Number(k), 1e7) && whole(v, MAX_HAVE)) out[Number(k)] = whole(v, MAX_HAVE);
  }
  return out;
}

// Null when it isn't a set of lists at all
export function cleanLists(raw: unknown): ShopList[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: ShopList[] = [];
  for (const l of raw as Partial<ShopList>[]) {
    if (!l || typeof l.id !== "string" || !/^[\w-]{1,40}$/.test(l.id) || seen.has(l.id)) continue;
    seen.add(l.id);
    out.push({ id: l.id, name: cleanName(String(l.name ?? "")) || "My list", items: cleanEntries(l.items), have: cleanHave(l.have) });
  }
  return out.slice(0, MAX_LISTS);
}

const same = (a: ShopList, b: ShopList) => {
  const key = (l: ShopList) => JSON.stringify([l.items.map((e) => `${e.kind}${e.id}x${e.n}`).sort(), Object.entries(l.have).sort()]);
  return key(a) === key(b);
};

function freeName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  for (let i = 1; ; i++) {
    const tail = i === 1 ? "" : ` (${i})`;
    const n = name.slice(0, MAX_NAME - tail.length) + tail;
    if (!used.has(n.toLowerCase())) return n;
  }
}

// Both sets of lists, never adding two together: one that differs from a
// list of the same name is kept beside it under a new name.
export function keepBoth(account: ShopList[], mine: ShopList[], newId: () => string): ShopList[] {
  const out = [...account];
  for (const l of mine) {
    if (!l.items.length && !Object.keys(l.have).length) continue;
    if (account.some((a) => (a.id === l.id || a.name.toLowerCase() === l.name.toLowerCase()) && same(a, l))) continue;
    out.push({ ...l, id: out.some((a) => a.id === l.id) ? newId() : l.id, name: freeName(l.name, out.map((a) => a.name)) });
  }
  return out;
}

// ---- Changes. Each takes the lists and gives new ones, so it can be redone
// on top of a newer copy from another device.
export type Change = (lists: ShopList[]) => ShopList[];
const on = (id: string, fn: (l: ShopList) => ShopList): Change => (lists) => lists.map((l) => (l.id === id ? fn(l) : l));

export const createList = (id: string, name: string): Change => (lists) =>
  lists.length >= MAX_LISTS || lists.some((l) => l.id === id) ? lists : [...lists, { id, name: freeName(cleanName(name) || "My list", lists.map((l) => l.name)), items: [], have: {} }];
export const renameList = (id: string, name: string): Change => (lists) =>
  cleanName(name) ? on(id, (l) => ({ ...l, name: freeName(cleanName(name), lists.filter((x) => x.id !== id).map((x) => x.name)) }))(lists) : lists;
export const deleteList = (id: string): Change => (lists) => lists.filter((l) => l.id !== id);
export const setCount = (id: string, kind: ListEntry["kind"], item: number, n: number): Change =>
  on(id, (l) => ({ ...l, items: n < 1 ? l.items.filter((e) => e.kind !== kind || e.id !== item) : l.items.map((e) => (e.kind === kind && e.id === item ? { ...e, n: Math.min(MAX_COUNT, Math.floor(n)) } : e)) }));
export const setHave = (id: string, item: number, n: number): Change => on(id, (l) => ({ ...l, have: cleanHave({ ...l.have, [item]: n }) }));
// Goes to the first list, or a new one, when that list is gone
export const addEntry = (id: string, kind: ListEntry["kind"], item: number, n: number): Change => (lists) => {
  const to = lists.find((l) => l.id === id) ?? lists[0];
  if (!to) return [{ id, name: "My list", items: [{ kind, id: item, n }], have: {} }];
  return on(to.id, (l) => {
    if (l.items.some((e) => e.kind === kind && e.id === item)) return { ...l, items: l.items.map((e) => (e.kind === kind && e.id === item ? { ...e, n: Math.min(MAX_COUNT, e.n + n) } : e)) };
    return l.items.length >= MAX_ENTRIES ? l : { ...l, items: [...l.items, { kind, id: item, n }] };
  })(lists);
};
