// Price alerts (2026-12-23, from the site review): tell me when an item is
// cheap enough to buy, or dear enough to sell. Pure rules shared by the
// server (lib/priceAlertStore.ts) and the pages. Prices are copper, for one.

export type AlertDir = "below" | "above";
export type PriceAlert = {
  id: string;
  item: number;
  house: number;
  dir: AlertDir;
  price: number;
  qty: number; // below: how many must be for sale at that price
};
export type AlertSettings = { rev: number; alerts: PriceAlert[] };

export const MAX_ALERTS = 50;
export const MAX_PRICE = 1e10;
export const NO_ALERTS: AlertSettings = { rev: 0, alerts: [] };

const whole = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null);

// Checks what the browser sent; null when any of it makes no sense
export function cleanAlerts(raw: unknown): AlertSettings | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.alerts) || s.alerts.length > MAX_ALERTS) return null;
  const rev = whole(s.rev, 0, 1e9);
  if (rev === null) return null;
  const alerts: PriceAlert[] = [];
  const ids = new Set<string>();
  for (const a of s.alerts as Record<string, unknown>[]) {
    if (!a || typeof a !== "object") return null;
    const item = whole(a.item, 1, 1e8);
    const house = whole(a.house, 1, 1e6);
    const price = whole(a.price, 1, MAX_PRICE);
    const qty = whole(a.qty, 1, 100000);
    if (typeof a.id !== "string" || !/^[\w-]{1,40}$/.test(a.id) || ids.has(a.id)) return null;
    if (!item || !house || !price || !qty || (a.dir !== "below" && a.dir !== "above")) return null;
    ids.add(a.id);
    alerts.push({ id: a.id, item, house, dir: a.dir, price, qty: a.dir === "below" ? qty : 1 });
  }
  return { rev, alerts };
}

// What the Auction House says about one alert: the cheapest one listed, how
// many are for sale at the alert's price or less, and whether that's a hit.
// `ladder` is [price, how many, auctions] from the cheapest up; price 0 is a
// bid-only auction. Nothing listed is never a hit.
export type AlertState = { hit: boolean; cheapest: number | null; available: number };
export function checkAlert(a: PriceAlert, ladder: readonly (readonly number[])[]): AlertState {
  const sale = ladder.filter(([p]) => p > 0);
  const cheapest = sale.length ? Math.min(...sale.map(([p]) => p)) : null;
  const available = sale.reduce((n, [p, q]) => n + (p <= a.price ? q : 0), 0);
  return { cheapest, available, hit: cheapest !== null && (a.dir === "below" ? available >= a.qty : cheapest >= a.price) };
}

// "12g 40s", "3s 5c" - for popups, which have no coin pictures
export function moneyText(c: number): string {
  const [g, s, k] = [Math.floor(c / 10000), Math.floor((c % 10000) / 100), c % 100];
  return [g && `${g.toLocaleString("en-US")}g`, s && `${s}s`, !g && k && `${k}c`].filter(Boolean).join(" ") || "0c";
}
