// What farmed loot really sold for (2026-12-24). Forever Gold 1.12.22 logs
// each auction sale, vendor sale and deposit for items your trips looted
// (addon/ForeverGold/Sales.lua). Pure sums that match them back to trips.
// Money is in copper.
//
// The game doesn't say where a sold item came from, so sales go to trips by
// item, oldest trip first. Anything you also bought joins the same queue, so
// reselling isn't counted as farming.

export type SaleKind = "a" | "v" | "d" | "b"; // auction sale, vendor sale, deposit, bought
export type Sale = { n: number; t: number; k: SaleKind; id: number; q: number; v: number };
export type Loot = [id: number, count: number, value: number];
export type SalesFile = {
  v: 1;
  since: number; // when the log began
  log: Sale[]; // oldest first
  loot: Record<string, { ended: number; items: Loot[] }>; // by trip key
  have: [number, number][]; // what all their characters hold
};
export const NO_SALES: SalesFile = { v: 1, since: 0, log: [], loot: {}, have: [] };

export type Real = {
  auctions: number;
  vendors: number;
  deposits: number;
  made: number; // coin + auctions + vendors - deposits - spent at vendors
  sold: number; // 0 to 1: how much of the loot, by estimated value, has sold
  unsold: number; // estimated value of what's still in bags, banks or listed
  wait: number | null; // seconds from the end of the trip to an auction sale, over the items sold
};
export type ItemReal = { id: number; farmed: number; sold: number; auctioned: number; each: number | null; estimate: number; have: number; wait: number | null };
type TripIn = { key: string; t: number; coin?: number; spent?: number };
type Lot = { key: string | null; t: number; ended: number; left: number; each: number };

export function settle(trips: TripIn[], f: SalesFile, listed: [number, number][]): { trips: Map<string, Real>; items: ItemReal[] } {
  const known = trips.filter((t) => f.since > 0 && t.t >= f.since && f.loot[t.key]).sort((a, b) => a.t - b.t);
  const out = new Map<string, Real>();
  const soldValue = new Map<string, number>();
  const waits = new Map<string, { units: number; secs: number }>();
  const lots = new Map<number, Lot[]>();
  const items = new Map<number, { farmed: number; est: number; sold: number; auctioned: number; ah: number; secs: number }>();
  for (const t of known) {
    out.set(t.key, { auctions: 0, vendors: 0, deposits: 0, made: 0, sold: 0, unsold: 0, wait: null });
    const { ended, items: loot } = f.loot[t.key];
    for (const [id, n, v] of loot) {
      if (n <= 0) continue;
      lots.set(id, [...(lots.get(id) ?? []), { key: t.key, t: t.t, ended, left: n, each: v / n }]);
      const e = items.get(id) ?? { farmed: 0, est: 0, sold: 0, auctioned: 0, ah: 0, secs: 0 };
      e.farmed += n;
      e.est += v;
      items.set(id, e);
    }
  }
  for (const s of [...f.log].sort((a, b) => a.t - b.t || a.n - b.n)) {
    const queue = lots.get(s.id);
    if (!queue || s.q <= 0) continue;
    if (s.k === "b") {
      queue.push({ key: null, t: s.t, ended: s.t, left: s.q, each: 0 });
      queue.sort((a, b) => a.t - b.t);
      continue;
    }
    let need = s.q;
    for (const lot of queue) {
      if (need <= 0 || lot.t > s.t) break;
      const n = Math.min(need, lot.left);
      if (n <= 0) continue;
      need -= n;
      if (s.k !== "d") lot.left -= n;
      if (!lot.key) continue;
      const real = out.get(lot.key)!;
      const share = (s.v * n) / s.q;
      if (s.k === "d") {
        real.deposits += share;
        continue;
      }
      soldValue.set(lot.key, (soldValue.get(lot.key) ?? 0) + lot.each * n);
      const item = items.get(s.id)!;
      item.sold += n;
      if (s.k === "v") {
        real.vendors += share;
        continue;
      }
      real.auctions += share;
      const secs = Math.max(0, s.t - lot.ended) * n;
      const w = waits.get(lot.key) ?? { units: 0, secs: 0 };
      waits.set(lot.key, { units: w.units + n, secs: w.secs + secs });
      item.auctioned += n;
      item.ah += share;
      item.secs += secs;
    }
  }
  // What's left: only as much as they still hold or have listed. The rest
  // was used, crafted with or given away. Newest first, as old stock sells first.
  const held = new Map<number, number>();
  for (const [id, n] of [...f.have, ...listed]) held.set(id, (held.get(id) ?? 0) + n);
  const kept = new Map<number, number>();
  for (const [id, queue] of lots) {
    let spare = held.get(id) ?? 0;
    for (const lot of [...queue].reverse()) {
      const n = Math.min(spare, lot.left);
      spare -= n;
      if (!lot.key || n <= 0) continue;
      out.get(lot.key)!.unsold += lot.each * n;
      kept.set(id, (kept.get(id) ?? 0) + n);
    }
  }
  for (const t of known) {
    const r = out.get(t.key)!;
    const total = f.loot[t.key].items.reduce((n, [, , v]) => n + v, 0);
    const w = waits.get(t.key);
    for (const k of ["auctions", "vendors", "deposits", "unsold"] as const) r[k] = Math.round(r[k]);
    r.made = (t.coin ?? 0) + r.auctions + r.vendors - r.deposits - (t.spent ?? 0);
    r.sold = total ? Math.min(1, (soldValue.get(t.key) ?? 0) / total) : 1;
    r.wait = w ? Math.round(w.secs / w.units) : null;
  }
  return {
    trips: out,
    items: [...items]
      .map(([id, e]): ItemReal => ({
        id,
        farmed: e.farmed,
        sold: e.sold,
        auctioned: e.auctioned,
        each: e.auctioned ? Math.round(e.ah / e.auctioned) : null,
        estimate: Math.round(e.est / e.farmed),
        have: kept.get(id) ?? 0,
        wait: e.auctioned ? Math.round(e.secs / e.auctioned) : null,
      }))
      .sort((a, b) => b.estimate * b.farmed - a.estimate * a.farmed),
  };
}

// ---- what the tray sends (user-controlled input) ----
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []);
const MAX_LOG = 3000;
const MAX_TRIPS = 300;

// The file with one upload folded in, or null when it adds nothing (an
// addon from before 1.12.22, or the same data again).
export function foldSales(had: SalesFile, data: unknown): SalesFile | null {
  const d = (data ?? {}) as { sales?: { since?: unknown; log?: unknown; have?: unknown }; sessions?: unknown };
  if (!d.sales || typeof d.sales !== "object") return null;
  const since = num(d.sales.since, 0, 4e9);
  if (!since) return null;
  const log = new Map(had.log.map((s) => [`${s.n}|${s.t}`, s]));
  for (const raw of list(d.sales.log).slice(0, 400)) {
    const r = raw as Record<string, unknown>;
    const s = { n: num(r?.n, 0, 1e9), t: num(r?.t, 0, 4e9), k: r?.k as SaleKind, id: num(r?.id, 0, 1e7), q: num(r?.q, 0, 1e6), v: num(r?.v, 0, 1e12) };
    if (s.n && s.t && s.id && s.q && ["a", "v", "d", "b"].includes(s.k)) log.set(`${s.n}|${s.t}`, s);
  }
  const loot = { ...had.loot };
  for (const raw of list(d.sessions).slice(0, 30)) {
    const s = raw as Record<string, unknown>;
    const t = num(s?.t, 0, 4e9);
    if (!t || s.loot === undefined) continue;
    const got = list(s.loot).slice(0, 120).map(list).map((x): Loot => [num(x[0], 0, 1e7), num(x[1], 0, 1e7), num(x[2], 0, 1e13)]).filter((x) => x[0] && x[1]);
    loot[`${t}|${typeof s.who === "string" ? s.who.slice(0, 60) : ""}`] = { ended: Math.max(t, num(s.ended, 0, 4e9)), items: got };
  }
  const next: SalesFile = {
    v: 1,
    since: had.since ? Math.min(had.since, since) : since,
    log: [...log.values()].sort((a, b) => a.t - b.t || a.n - b.n).slice(-MAX_LOG),
    loot: Object.fromEntries(Object.entries(loot).sort((a, b) => parseInt(b[0]) - parseInt(a[0])).slice(0, MAX_TRIPS)),
    have: list(d.sales.have).slice(0, 2000).map(list).map((x): [number, number] => [num(x[0], 0, 1e7), num(x[1], 0, 1e7)]).filter((x) => x[0] && x[1]).sort((a, b) => a[0] - b[0]),
  };
  return JSON.stringify(next) === JSON.stringify(had) ? null : next;
}
