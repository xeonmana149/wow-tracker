// Server-only. Names, icons and vendor prices for everything on the
// auction house, so the Auction House pages can show more than item ids.
//
// Forever's own item data (Blizzard's static-forever-us namespace) comes
// first - it has Forever's real vendor prices and its new items. It's
// missing some items, so the site's items table (classic data) fills those
// in. Icons always come from Forever's item media, which covers everything.
//
// Kept as one file in the market bucket and topped up a little on every
// collection, so new items get a name within an hour or two.

import { blizzardGet } from "./blizzard";
import { getJson, getJsonOrThrow, putJson } from "./marketStore";
import { nameRank } from "./nameSearch";
import { supabaseAdmin } from "./supabaseAdmin";

const FILE = "item-info.json";
const NAMESPACE = "static-forever-us";
const REGION = "us";
// Don't ask again about an id Blizzard didn't know for this long.
const RETRY_MISSING = 7 * 86400;

// [name, quality ("COMMON"...), item class, item subclass, vendor sell price,
//  icon file id, source]
// source: 1 = Forever's own data; 2 = read from the WoW Forever game client
// itself (scripts imported once from the owner's Forever Gold saved data);
// 0/absent = the site's old classic items table (vendor price often wrong).
// 1 and 2 have trustworthy vendor prices.
export type ItemInfo = [string, string, string, string, number, number, number?];
export const vendorTrusted = (i: ItemInfo | undefined) => !!i && (i[6] === 1 || i[6] === 2);

// Which label a vendor price gets (app/SourceMark). Only Blizzard's can be
// checked again; a patch may have changed the ones read from the game since.
export const VENDOR_READ = "November 2026";
export const vendorFrom = (i: ItemInfo | undefined): "forever" | "old" | "classic" => (i?.[6] === 1 ? "forever" : i?.[6] === 2 ? "old" : "classic");

// miss: ids Blizzard has no data for at all, and when we last asked.
// chk: ids we only have second-hand (classic table) or icon-less data for,
// and when we last asked Blizzard again.
// wh: ids we asked Wowhead about (fillFromWowhead), and when.
type InfoFile = { v: 1; items: Record<string, ItemInfo>; miss: Record<string, number>; chk?: Record<string, number>; wh?: Record<string, number> };

// Entries worth asking Blizzard about again now and then.
const incomplete = (i: ItemInfo | undefined) => !!i && (!vendorTrusted(i) || !i[5]);

// Egress (2026-12-18, Supabase free plan over its 5 GB): the 0.6 MB file was
// downloaded ~250 times a day - every 10 minutes per server copy, plus on
// every name top-up. A tiny version file now says when it last changed, and
// it's only downloaded again when that moves.
const VER_FILE = "item-info-ver.json";
const VER_CHECK = 60 * 1000;
const MEM_MAX = 6 * 3600 * 1000; // re-read now and then even if no version file
let mem: { file: InfoFile; ver: number; at: number; checked: number } | null = null;

export async function loadItemInfo(fresh = false): Promise<InfoFile> {
  const now = Date.now();
  if (mem && !fresh && now - mem.checked < VER_CHECK) return mem.file;
  const ver = (await getJson<{ v: number }>(VER_FILE))?.v ?? 0;
  if (mem && ver && mem.ver === ver && now - mem.at < MEM_MAX) {
    mem.checked = now;
    return mem.file;
  }
  // `fresh` is for saving back, so a failed read must stop it. A page shows
  // the names it had, or none, and tries again next time.
  let read: InfoFile | null;
  try {
    read = (await getJsonOrThrow(FILE)) as InfoFile | null;
  } catch (e) {
    if (fresh) throw e;
    return mem?.file ?? { v: 1, items: {}, miss: {} };
  }
  const file = read ?? { v: 1, items: {}, miss: {} };
  file.items ??= {};
  file.miss ??= {};
  mem = { file, ver, at: now, checked: now };
  return file;
}

export function iconUrl(fileId: number | null | undefined): string | null {
  return fileId ? `https://render.worldofwarcraft.com/forever-us/icons/56/${fileId}.jpg` : null;
}

export const QUALITY_COLOR: Record<string, string> = {
  POOR: "#9d9d9d",
  COMMON: "#ffffff",
  UNCOMMON: "#1eff00",
  RARE: "#0070dd",
  EPIC: "#a335ee",
  LEGENDARY: "#ff8000",
};

type ItemBody = {
  name?: string;
  quality?: { type?: string };
  item_class?: { name?: string };
  item_subclass?: { name?: string };
  sell_price?: number;
};
type MediaBody = { assets?: { key?: string; value?: string; file_data_id?: number }[] };

// One Blizzard request, retried once if Blizzard says "slow down" or has a
// hiccup. Only a 404 means the item really isn't there.
async function getWithRetry(path: string, params: Record<string, string>) {
  let res = await blizzardGet(REGION, path, params);
  if (!res.ok && res.status !== 404) {
    await new Promise((r) => setTimeout(r, 1200));
    res = await blizzardGet(REGION, path, params);
  }
  return res;
}

// null = Blizzard didn't answer properly; try this item again another time.
async function fetchOne(id: number): Promise<{ info: ItemInfo | null; known: boolean } | null> {
  const params = { namespace: NAMESPACE, locale: "en_US" };
  const [item, media] = await Promise.all([
    getWithRetry(`/data/wow/item/${id}`, params),
    getWithRetry(`/data/wow/media/item/${id}`, params),
  ]);
  if ((!item.ok && item.status !== 404) || (!media.ok && media.status !== 404)) return null;
  const asset = media.ok ? (media.body as MediaBody).assets?.find((a) => a.key === "icon") : undefined;
  const icon = asset?.file_data_id ?? Number(asset?.value?.match(/\/(\d+)\.jpg$/)?.[1] ?? 0);
  if (item.ok) {
    const b = item.body as ItemBody;
    return {
      info: [
        b.name ?? `Item ${id}`,
        b.quality?.type ?? "COMMON",
        b.item_class?.name ?? "",
        b.item_subclass?.name ?? "",
        b.sell_price ?? 0,
        icon,
        1,
      ],
      known: true,
    };
  }
  // Not in Forever's data: the caller fills in from the items table.
  return { info: icon ? ["", "", "", "", 0, icon] : null, known: false };
}

// Looks up to `limit` item ids we don't have yet. Returns how many were added.
export async function topUpItemInfo(ids: number[], limit = 150, concurrency = 8): Promise<number> {
  const file = await loadItemInfo();
  const now = Math.floor(Date.now() / 1000);
  const chk = file.chk ?? {};
  // New items first, then ones we only have second-hand or icon-less data for.
  const fresh = ids.filter((id) => (file.miss[id] ? now - file.miss[id] >= RETRY_MISSING : !file.items[id]));
  const recheck = ids.filter((id) => !file.miss[id] && incomplete(file.items[id]) && now - (chk[id] ?? 0) >= RETRY_MISSING);
  const todo = [...new Set([...fresh, ...recheck])].slice(0, limit);
  if (todo.length === 0) return 0;

  const results = new Map<number, { info: ItemInfo | null; known: boolean }>();
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const id = todo[next++];
      try {
        const r = await fetchOne(id);
        if (r) results.set(id, r);
      } catch {
        // Network hiccup - try again next time.
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));

  // Fill the ones Forever didn't know from the site's items table.
  const unknown = [...results].filter(([, r]) => !r.known).map(([id]) => id);
  const fromTable = new Map<number, TableRow>();
  for (let i = 0; i < unknown.length; i += 300) {
    const { data } = await supabaseAdmin
      .from("items")
      .select("id, name, quality, item_class, item_subclass, sell_price")
      .in("id", unknown.slice(i, i + 300));
    for (const row of data ?? []) fromTable.set(row.id, row);
  }

  if (results.size === 0) return 0;
  // Apply our answers to the newest copy of the file, not the (possibly
  // minutes old) one this server instance had cached, so two servers topping
  // up at once don't undo each other's work.
  const latest = await loadItemInfo(true);
  latest.items ??= {};
  latest.miss ??= {};
  const latestChk = (latest.chk ??= {});
  const added = applyResults(latest, latestChk, results, fromTable, now);
  await putJson(FILE, latest);
  const ver = Date.now();
  await putJson(VER_FILE, { v: ver });
  mem = { file: latest, ver, at: ver, checked: ver };
  return added;
}

// Patches change what vendors pay (2026-12-24: Golem Heart went from 2g 50s
// to 50s, and the site went on calling it a deal), so saved prices are
// checked against Blizzard again: `first` (what looks like a vendor deal)
// every time, and everything else in turn over ROUND_HOURS. The turn comes
// from the clock, so nothing extra is stored, and the file is only saved
// when a price really changed. Returns how many did.
const ROUND_HOURS = 72;
export async function recheckVendorPrices(first: number[], now = Date.now()): Promise<number> {
  const file = await loadItemInfo();
  const turn = Math.floor(now / 3_600_000) % ROUND_HOURS;
  const theirs = (id: number) => file.items[id]?.[6] === 1; // only these are in Blizzard's data
  const todo = [...new Set([...first, ...Object.keys(file.items).map(Number).filter((id) => id % ROUND_HOURS === turn)])].filter(theirs);
  const changed = new Map<number, number>();
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const id = todo[next++];
      try {
        const r = await getWithRetry(`/data/wow/item/${id}`, { namespace: NAMESPACE, locale: "en_US" });
        if (!r.ok) continue;
        const price = (r.body as ItemBody).sell_price ?? 0;
        if (price !== file.items[id][4]) changed.set(id, price);
      } catch {
        // Network hiccup: its turn comes round again
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  if (!changed.size) return 0;
  // Into the newest copy, as topUpItemInfo does
  const latest = await loadItemInfo(true);
  for (const [id, price] of changed) if (latest.items[id]?.[6] === 1) latest.items[id][4] = price;
  await putJson(FILE, latest);
  const ver = Date.now();
  await putJson(VER_FILE, { v: ver });
  mem = { file: latest, ver, at: ver, checked: ver };
  return changed.size;
}

type TableRow = { name: string; quality: string | null; item_class: string | null; item_subclass: string | null; sell_price: number | null };

const unnamed = (i: ItemInfo | undefined) => !i?.[0] || /^Item \d+$|^Retrieving item/i.test(i[0]);

// Items by name out of the same file, best match first: 1,210 things on the
// auction house aren't in the site's items table (2026-12-26, Frostmaul E'ko)
export async function findNamed(q: string, limit: number): Promise<{ id: number; name: string; color: string; icon: number }[]> {
  const { items } = await loadItemInfo();
  const hits: { id: number; name: string; color: string; icon: number; rank: number }[] = [];
  for (const [id, i] of Object.entries(items)) {
    if (unnamed(i)) continue;
    const rank = nameRank(i[0], q);
    if (rank !== null) hits.push({ id: Number(id), name: i[0], color: QUALITY_COLOR[i[1]] ?? "#ffffff", icon: i[5], rank });
  }
  return hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, limit);
}

const QUALITIES = ["POOR", "COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];
const RETRY_WOWHEAD = 30 * 86400;
export type WowheadBasics = { name: string; quality: string; cls: string; sub: string };

// Wowhead marks gear in its tooltips with the game's class numbers: 2 is a
// weapon, 4 is armor. Other kinds of item aren't marked.
export function readWowhead(b: { name?: string; quality?: number; tooltip?: string }): WowheadBasics | null {
  if (!b.name) return null;
  const kind = b.tooltip?.match(/<!--scstart([24]):-?\d+-->(?:<span[^>]*>)?([^<]*)/);
  return { name: b.name, quality: QUALITIES[b.quality ?? 1] ?? "COMMON", cls: kind ? (kind[1] === "2" ? "Weapon" : "Armor") : "", sub: kind?.[2] ?? "" };
}

// Names (and gear types) neither Blizzard nor the items table has: 157 things
// on the auction house showed as "Item 273887". Returns how many it filled in.
export async function fillFromWowhead(ids: number[], limit = 200): Promise<number> {
  const file = await loadItemInfo();
  const now = Math.floor(Date.now() / 1000);
  const wants = (i: ItemInfo | undefined) => !!i && (unnamed(i) || !i[2]);
  const todo = [...new Set(ids)]
    .filter((id) => wants(file.items[id]) && now - (file.wh?.[id] ?? 0) >= RETRY_WOWHEAD)
    .sort((a, b) => Number(unnamed(file.items[b])) - Number(unnamed(file.items[a])))
    .slice(0, limit);
  const got = new Map<number, WowheadBasics | null>();
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const id = todo[next++];
      try {
        const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (res.ok) got.set(id, readWowhead(await res.json()));
        else if (res.status === 404) got.set(id, null);
      } catch {
        // No answer: asked again next time
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (!got.size) return 0;
  // Into the newest copy, as topUpItemInfo does
  const latest = await loadItemInfo(true);
  const wh = (latest.wh ??= {});
  let filled = 0;
  for (const [id, w] of got) {
    wh[id] = now;
    const i = latest.items[id];
    if (!w || !wants(i)) continue;
    if (unnamed(i)) {
      i[0] = w.name;
      i[1] = w.quality;
      filled++;
    }
    if (!i[2] && w.cls) {
      i[2] = w.cls;
      i[3] = w.sub;
    }
  }
  await putJson(FILE, latest);
  const ver = Date.now();
  await putJson(VER_FILE, { v: ver });
  mem = { file: latest, ver, at: ver, checked: ver };
  return filled;
}

function applyResults(
  file: InfoFile,
  chk: Record<string, number>,
  results: Map<number, { info: ItemInfo | null; known: boolean }>,
  fromTable: Map<number, TableRow>,
  now: number
): number {
  let added = 0;
  for (const [id, r] of results) {
    const had = file.items[id];
    if (had) chk[id] = now;
    if (r.known && r.info) {
      file.items[id] = r.info;
      delete chk[id];
      delete file.miss[id];
      added++;
      continue;
    }
    const row = fromTable.get(id);
    // The classic table sometimes holds the client's "still loading" text
    // instead of a name; never take that.
    const tableName = row?.name && !/^Retrieving item/i.test(row.name) ? row.name : null;
    const icon = r.info?.[5] || had?.[5] || 0;
    if (had?.[6] === 2) {
      // Straight from the game client: better than the classic table.
      if (icon && !had[5]) had[5] = icon;
    } else if (row && tableName) {
      file.items[id] = [tableName, row.quality ?? "COMMON", row.item_class || had?.[2] || "", row.item_subclass || had?.[3] || "", row.sell_price ?? 0, icon, 0];
      added++;
    } else if (had && !/^Retrieving item/i.test(had[0])) {
      if (icon && !had[5]) had[5] = icon;
    } else {
      file.miss[id] = now;
      file.items[id] = [`Item ${id}`, "COMMON", "", "", 0, icon, 0];
    }
  }
  return added;
}
