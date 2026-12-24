// Server-only. What vendors ask in currencies, as read in the game by the
// addon (1.9.34+) whenever somebody opens one. One small file in the market
// bucket, shared by everyone; it adds to lib/data/vendor-sources.json.

import "server-only";
import type { Price } from "./currencies";
import { getJson, getJsonOrThrow, putJson } from "./marketStore";

export type SeenCost = { npc: number; vendor: string; zone: string; side: "Alliance" | "Horde" | null; copper: number; price: Price[]; t: number };
type File = { v: 1; items: Record<string, SeenCost[]> };
const FILE = "vendor-costs.json";
const KEEP_MS = 5 * 60_000;
const MOST = 3000; // items

const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanCosts(raw: unknown): (SeenCost & { item: number })[] {
  if (!Array.isArray(raw)) return [];
  const now = Math.floor(Date.now() / 1000);
  return raw.slice(0, 600).flatMap((x) => {
    const item = int(x?.item), npc = int(x?.npc), t = int(x?.t);
    const vendor = str(x?.vendor, 60);
    const price = (Array.isArray(x?.price) ? x.price : []).slice(0, 5).flatMap((p: { n?: unknown; name?: unknown }) => {
      const n = int(p?.n), name = str(p?.name, 60);
      return n && name ? [{ n, name }] : [];
    });
    if (!item || !npc || !vendor || !t || t > now + 86400 || !price.length || price.length !== x.price.length) return [];
    return [{ item, npc, vendor, zone: str(x?.zone, 60), side: x?.side === "Alliance" || x?.side === "Horde" ? x.side : null, copper: int(x?.copper) ?? 0, price, t }];
  });
}

let memo: { at: number; data: Promise<Record<string, SeenCost[]>> } | null = null;
export function seenCosts(): Promise<Record<string, SeenCost[]>> {
  if (memo && Date.now() - memo.at < KEEP_MS) return memo.data;
  const data = getJson<File>(FILE).then((f) => f?.items ?? {});
  memo = { at: Date.now(), data };
  return data;
}

const same = (a: SeenCost, b: SeenCost) => a.copper === b.copper && a.zone === b.zone && a.side === b.side && JSON.stringify(a.price) === JSON.stringify(b.price);
export async function keepCosts(raw: unknown): Promise<void> {
  const got = cleanCosts(raw);
  if (!got.length) return;
  const news = (items: Record<string, SeenCost[]>) => got.filter(({ item, ...c }) => {
    const had = items[item]?.find((x) => x.npc === c.npc);
    return !had || (had.t < c.t && !same(had, c));
  });
  // Most syncs bring nothing new, and don't need the file read again
  if (!news(await seenCosts()).length) return;
  const items = { ...(((await getJsonOrThrow(FILE)) as File | null)?.items ?? {}) };
  const add = news(items);
  for (const { item, ...c } of add) if (items[item] || Object.keys(items).length < MOST) items[item] = [...(items[item] ?? []).filter((x) => x.npc !== c.npc), c].slice(-12);
  if (add.length) await putJson(FILE, { v: 1, items } satisfies File);
  memo = null;
}
