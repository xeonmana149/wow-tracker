// Currencies gear is bought with: Tarnished Undermine Reals, Marks of Honor,
// Honor and so on (2026-12-24, "include reals and currency and cost and how
// many you have and how many you need"). The addon (1.9.34+) sends what the
// character holds with the PvP totals, as characters.pvp.purse. Matched by
// name, because some are items and some are in the currency list.

export type Price = { n: number; name: string };
export type Purse = Record<string, number>; // by lower-case name, bags and bank

const text = (v: unknown, max = 60) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);

export type PurseRow = { name: string; n: number };
export function purseRows(raw: unknown): PurseRow[] | null {
  const list = raw && typeof raw === "object" ? (raw as { list?: unknown }).list : null;
  if (!Array.isArray(list)) return null;
  const out = new Map<string, PurseRow>();
  for (const x of list.slice(0, 200)) {
    const name = text(x?.name);
    const n = whole(x?.n);
    if (!name || n === null) continue;
    // The same one can be an item and in the currency list
    const had = out.get(name.toLowerCase());
    if (!had || had.n < n) out.set(name.toLowerCase(), { name, n });
  }
  return [...out.values()];
}
export function toPurse(raw: unknown): Purse | null {
  const rows = purseRows(raw);
  return rows && Object.fromEntries(rows.map((r) => [r.name.toLowerCase(), r.n]));
}
// Null when it isn't known
export const held = (purse: Purse | null | undefined, name: string): number | null => purse?.[name.toLowerCase()] ?? null;

export function currencyName(name: string, n: number): string {
  if (n === 1 || /honor$/i.test(name) && !/\bmark of\b/i.test(name)) return name;
  if (/\b(mark|badge|emblem|seal|token) of\b/i.test(name)) return name.replace(/\b(mark|badge|emblem|seal|token) of\b/i, "$1s of");
  return /s$/i.test(name) ? name : `${name}s`;
}
export const priceText = (p: Price[]) => p.map((x) => `${x.n.toLocaleString("en-US")} ${currencyName(x.name, x.n)}`).join(" and ");
// "has 37, needs 63 more"
export function heldText(p: Price, purse: Purse | null | undefined): { ok: boolean; text: string } | null {
  const h = held(purse, p.name);
  if (h === null) return null;
  return h >= p.n ? { ok: true, text: `has ${h.toLocaleString("en-US")}` } : { ok: false, text: `has ${h.toLocaleString("en-US")}, needs ${(p.n - h).toLocaleString("en-US")} more` };
}
