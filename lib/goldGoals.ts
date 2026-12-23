// Gold goals (2026-12-23, from the site review): what you're saving for, how
// much of your gold is put by for it, and so how much is free to spend.
// Pure sums shared by the server (lib/goldWallet.ts) and the page.
// Everything is in copper.

export type GoalKind = "buy" | "item" | "total";
export type GoldGoal = {
  id: string;
  kind: GoalKind; // something with a price you know, an item, or a total to reach
  name: string;
  item: number | null;
  target: number; // for an item, 0 = whatever it costs today
  aside: number; // put by for this
  done: number | null; // when it was bought or reached, unix seconds
};
export type GoldSettings = { rev: number; floor: number; goals: GoldGoal[] };

export const MAX_GOALS = 30;
export const MAX_COPPER = 1e10; // a million gold
export const NO_SETTINGS: GoldSettings = { rev: 0, floor: 0, goals: [] };

const amount = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_COPPER ? v : null);

// Checks what the browser sent; null when any of it makes no sense
export function cleanSettings(raw: unknown): GoldSettings | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.goals) || s.goals.length > MAX_GOALS) return null;
  const floor = amount(s.floor);
  const rev = amount(s.rev);
  if (floor === null || rev === null) return null;
  const goals: GoldGoal[] = [];
  const ids = new Set<string>();
  for (const g of s.goals as Record<string, unknown>[]) {
    if (!g || typeof g !== "object") return null;
    const target = amount(g.target);
    const aside = amount(g.aside);
    const name = typeof g.name === "string" ? g.name.trim() : "";
    const kind = g.kind === "buy" || g.kind === "item" || g.kind === "total" ? g.kind : null;
    const item = kind === "item" ? amount(g.item) : null;
    if (typeof g.id !== "string" || !/^[\w-]{1,40}$/.test(g.id) || ids.has(g.id)) return null;
    if (!kind || target === null || aside === null || !name || name.length > 80) return null;
    if (kind === "item" ? !item : target === 0) return null;
    ids.add(g.id);
    goals.push({ id: g.id, kind, name, item, target, aside: kind === "total" ? 0 : aside, done: g.done === null ? null : amount(g.done) });
  }
  return { rev, floor, goals };
}

export type Wallet = { total: number; floor: number; aside: number; free: number; over: number };

// Free = everything you have, less what you always keep and what is put by.
// Never below nothing; `over` is how much more is put by than you have.
export function wallet(total: number, s: GoldSettings): Wallet {
  const aside = s.goals.reduce((n, g) => n + (g.done ? 0 : g.aside), 0);
  const left = total - s.floor - aside;
  return { total, floor: s.floor, aside, free: Math.max(0, left), over: Math.max(0, -left) };
}

const DAY = 86400;
export type Pace = { perDay: number; days: number };

// Gold gained a day over the last two weeks, everyone added up, so gold sent
// between your own characters cancels out. Each character counts from its
// last balance before then, or its first one ever. Null with under 3 days.
export function pace(gold: Record<string, [number, number][]>, now: number, days = 14): Pace | null {
  const from = now - days * DAY;
  let gained = 0;
  let start = Infinity;
  let end = 0;
  for (const pts of Object.values(gold)) {
    if (!pts.length) continue;
    const base = pts.filter(([t]) => t <= from).at(-1) ?? pts[0];
    const last = pts[pts.length - 1];
    gained += last[1] - base[1];
    start = Math.min(start, Math.max(from, base[0]));
    end = Math.max(end, last[0]);
  }
  const span = (now - start) / DAY;
  if (!(end > from) || !(span >= 3)) return null;
  return { perDay: Math.round(gained / span), days: Math.round(span) };
}

export type FarmRate = { perHour: number; trips: number };

// The middle of your saved trips' gold an hour, so one lucky drop doesn't
// set the expectation. Trips with under 15 minutes of farming don't say enough.
export function farmRate(trips: { secs: number; act?: number; v: number }[]): FarmRate | null {
  const rates = trips.map((t) => ({ v: t.v, secs: t.act || t.secs })).filter((t) => t.secs >= 900).map((t) => (t.v / t.secs) * 3600).sort((a, b) => a - b);
  if (!rates.length) return null;
  const h = rates.length >> 1;
  return { perHour: Math.round(rates.length % 2 ? rates[h] : (rates[h - 1] + rates[h]) / 2), trips: rates.length };
}
