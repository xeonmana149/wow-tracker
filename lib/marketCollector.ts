// Server-only. Keeps the auction sale-rate data (lib/market.ts) up to date
// and stored in a private Supabase Storage bucket, one set of files per
// auction house:
//
//   meta-<house>.json        tiny: which snapshot we have, when we last checked
//   state-<house>.json.gz    every auction from the last snapshot + 14 days of counts and prices
//   rates-<house>.json       what the tray app hands the game
//   site-<house>.json.gz     what the website's Auction House pages show (history per item)
//   ladder-<house>.json.gz   everything listed right now, grouped by price
//
// A Vercel schedule (vercel.json) calls /api/market/collect every 20
// minutes, and every tray app's call to /api/market (about every 20
// minutes too) also collects when it's due.
// Checking costs nothing when Blizzard has no new snapshot (it answers 304),
// and a new snapshot appears about once an hour.

import recipeData from "./data/forever-recipes.json";
import { blizzardFetch } from "./blizzard";
import {
  applySnapshot,
  buildLadder,
  computeRates,
  computeSite,
  parseSnapshot,
  type HouseRates,
  type HouseState,
  type Ladder,
  type SiteData,
} from "./market";
import { fillFromWowhead, loadItemInfo, recheckVendorPrices, topUpItemInfo } from "./marketItems";
import { getGzJson, getGzJsonOrThrow, getJson, getJsonOrThrow, putGzJson, putJson } from "./marketStore";

export const MARKET_REGION = "us";
const NAMESPACE = `dynamic-forever-${MARKET_REGION}`;
// Blizzard's ruleset id doesn't filter anything (every ruleset lists the
// same houses), so 1 is as good as any.
const RULESET = 1;
// Don't even ask Blizzard more often than this.
const CHECK_EVERY = 5 * 60;

// Which auction houses to track. 113 is the US Horde house the owner's
// characters use (matched against their in-game scan 2026-11-17). Add a
// friend's house by setting MARKET_HOUSES="113,110" in Vercel - each one
// costs a ~25 MB download an hour. Valid ids come from
// /data/wow/ruleset/1/auctions/ (110-125).
export function marketHouses(): number[] {
  const raw = process.env.MARKET_HOUSES ?? "113";
  const ids = raw
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => n >= 100 && n <= 200);
  return [...new Set(ids)].slice(0, 4);
}

// What to call a house on the website. Only 113 has been matched to a
// faction so far; MARKET_HOUSE_NAMES="113:Horde,110:Alliance" adds more.
export function houseName(house: number): string {
  const names: Record<number, string> = { 113: "Horde" };
  for (const part of (process.env.MARKET_HOUSE_NAMES ?? "").split(",")) {
    const [id, name] = part.split(":");
    if (Number(id) && name?.trim()) names[Number(id)] = name.trim();
  }
  return names[house] ? `${names[house]} auction house` : `Auction house ${house}`;
}

type Meta = { snapT?: number; checkedAt?: number; last?: HouseState["last"]; error?: string };

const lastModified = (res: Response) => {
  const h = res.headers.get("last-modified");
  const t = h ? Math.floor(new Date(h).getTime() / 1000) : NaN;
  return Number.isFinite(t) ? t : 0;
};

export type CollectResult = {
  house: number;
  did: "skipped" | "unchanged" | "updated" | "error";
  snapT?: number;
  detail?: string;
  named?: number;
};

// The house state this server instance last saved, so the next snapshot
// (usually an hour later, often on the same warm instance) doesn't have to
// download the multi-MB state file again (2026-12-15: those downloads were
// about half of the Supabase egress). Only used when it matches the
// snapshot meta says is stored; dropped on any error.
const lastState = new Map<number, HouseState>();

// Brings one house up to date if a new snapshot is out. Safe to call as
// often as you like, and safe if two calls overlap.
export async function collectHouse(house: number, now = Math.floor(Date.now() / 1000)): Promise<CollectResult> {
  let meta: Meta;
  try {
    meta = ((await getJsonOrThrow(`meta-${house}.json`)) as Meta | null) ?? {};
  } catch (e) {
    return { house, did: "error", detail: e instanceof Error ? e.message : String(e) };
  }
  if (meta.checkedAt && now - meta.checkedAt < CHECK_EVERY) {
    return { house, did: "skipped", snapT: meta.snapT };
  }
  // Claim this check first so overlapping requests mostly skip it.
  await putJson(`meta-${house}.json`, { ...meta, checkedAt: now });

  try {
    const path = `/data/wow/ruleset/${RULESET}/auctions/${house}`;
    const params = { namespace: NAMESPACE };
    const ims: Record<string, string> = meta.snapT ? { "If-Modified-Since": new Date(meta.snapT * 1000).toUTCString() } : {};
    const gearRes = await blizzardFetch(MARKET_REGION, path, params, ims);
    if (gearRes.status === 304) {
      return { house, did: "unchanged", snapT: meta.snapT, named: await nameSome(house) };
    }
    if (!gearRes.ok) throw new Error(`auctions HTTP ${gearRes.status}`);
    const snapT = lastModified(gearRes);
    if (!snapT || (meta.snapT && snapT <= meta.snapT)) {
      await gearRes.body?.cancel();
      return { house, did: "unchanged", snapT: meta.snapT };
    }
    const gear = await gearRes.json();

    const comRes = await blizzardFetch(MARKET_REGION, `${path}/commodities`, params);
    if (!comRes.ok) throw new Error(`commodities HTTP ${comRes.status}`);
    if (lastModified(comRes) !== snapT) {
      // Caught Blizzard mid-update - the two halves are from different
      // hours. Try again on the next request.
      await comRes.body?.cancel();
      await putJson(`meta-${house}.json`, { ...meta, checkedAt: now - CHECK_EVERY + 60 });
      return { house, did: "skipped", snapT: meta.snapT, detail: "snapshot halves out of step" };
    }
    const com = await comRes.json();

    const kept = lastState.get(house);
    lastState.delete(house); // applySnapshot may change it; re-set after saving
    // A failed read throws: taken for "no history yet", it would save over
    // 14 days of prices.
    const prev = kept && meta.snapT && kept.snapT === meta.snapT ? kept : await getGzJsonOrThrow<HouseState>(`state-${house}.json.gz`);
    const state = applySnapshot(prev, house, snapT, parseSnapshot(gear, com));
    const rates = computeRates(state);

    // State first: if anything after it fails, the next run just finds
    // the snapshot already applied and carries on.
    await putGzJson(`state-${house}.json.gz`, state);
    await putJson(`rates-${house}.json`, rates);
    await putGzJson(`site-${house}.json.gz`, computeSite(state, rates));
    const ladder = buildLadder(state.a);
    await putGzJson(`ladder-${house}.json.gz`, ladder);
    await putJson(`meta-${house}.json`, { snapT, checkedAt: now, last: state.last });
    lastState.set(house, state);
    await recheckDeals(ladder);
    return { house, did: "updated", snapT };
  } catch (e) {
    lastState.delete(house);
    const msg = e instanceof Error ? e.message : String(e);
    await putJson(`meta-${house}.json`, { ...meta, checkedAt: now, error: msg }).catch(() => {});
    return { house, did: "error", detail: msg };
  }
}

// Anything listed for less than a vendor pays is checked again before anyone
// spends gold on it. The prices are saved by now, so this failing is no harm.
async function recheckDeals(ladder: Ladder): Promise<void> {
  try {
    const { items } = await loadItemInfo();
    const deals = Object.keys(ladder).filter((id) => ladder[id].some(([price]) => price > 0 && price < (items[id]?.[4] ?? 0)));
    await recheckVendorPrices(deals.map(Number));
  } catch (e) {
    console.error("vendor prices:", e);
  }
}

// Everything recipes make or need. Raid materials like Fiery Core may never
// be on the auction house, and used to show as "Item 17010".
const RECIPE_ITEMS = [
  ...new Set((recipeData.recipes as { item?: number | null; reagents: number[][] }[]).flatMap((r) => [r.item ?? 0, ...r.reagents.map(([id]) => id)])),
].filter((id) => id > 0);

// On a quiet check (no new snapshot), look up a few item names we don't
// have yet, so the Auction House pages fill in over time.
async function nameSome(house: number): Promise<number> {
  try {
    const rates = await readRates(house);
    if (!rates) return 0;
    // 400 a check since the routes got 300 s (was 120 under the 60 s cap)
    const ids = [...Object.keys(rates.items).map(Number), ...RECIPE_ITEMS];
    const added = await topUpItemInfo(ids, 400);
    return added + (await fillFromWowhead(ids));
  } catch {
    return 0;
  }
}

// Kept in memory per snapshot like the website files below (egress,
// 2026-12-18: every tray's /api/market call downloaded this 0.27 MB file,
// ~240 times a day). Declared as a function so it can use cachedRead below.
export function readRates(house: number): Promise<HouseRates | null> {
  return cachedRead(ratesCache, house, `rates-${house}.json`, getJson);
}

// ---------------------------------------------------------------------
// Reading for the website. Each server instance keeps the last copy in
// memory and only re-downloads when a newer snapshot has been stored.
// ---------------------------------------------------------------------

type Cached<T> = { snapT: number; value: T; checkedAt: number };
const ratesCache = new Map<number, Cached<HouseRates>>();
const siteCache = new Map<number, Cached<SiteData>>();
const ladderCache = new Map<number, Cached<Ladder>>();
const META_TTL = 60 * 1000;

async function cachedRead<T>(
  cache: Map<number, Cached<T>>,
  house: number,
  file: string,
  read: <U>(name: string) => Promise<U | null> = getGzJson
): Promise<T | null> {
  const hit = cache.get(house);
  if (hit && Date.now() - hit.checkedAt < META_TTL) return hit.value;
  const meta = await getJson<Meta>(`meta-${house}.json`);
  const snapT = meta?.snapT ?? 0;
  if (hit && hit.snapT === snapT) {
    hit.checkedAt = Date.now();
    return hit.value;
  }
  const value = await read<T>(file);
  if (!value) return hit?.value ?? null;
  cache.set(house, { snapT, value, checkedAt: Date.now() });
  return value;
}

// Houses collected before the website files existed only have the state:
// build both from it once, and save them for everyone else.
const rebuilding = new Map<number, Promise<boolean>>();
function rebuildFromState(house: number): Promise<boolean> {
  let p = rebuilding.get(house);
  if (!p) {
    p = doRebuild(house).finally(() => rebuilding.delete(house));
    rebuilding.set(house, p);
  }
  return p;
}

async function doRebuild(house: number): Promise<boolean> {
  const state = await getGzJson<HouseState>(`state-${house}.json.gz`);
  if (!state) return false;
  const rates = computeRates(state);
  await putGzJson(`site-${house}.json.gz`, computeSite(state, rates));
  await putGzJson(`ladder-${house}.json.gz`, buildLadder(state.a));
  return true;
}

async function readOrRebuild<T>(cache: Map<number, Cached<T>>, house: number, file: string): Promise<T | null> {
  const value = await cachedRead(cache, house, file);
  if (value) return value;
  if (!(await rebuildFromState(house))) return null;
  return cachedRead(cache, house, file);
}

// Every auction id in the latest snapshot -> [price each, quantity], for
// checking a player's own auctions. Built from the (big) state file, so it's
// kept in memory per snapshot.
const indexCache = new Map<number, Cached<Map<number, [number, number]>>>();
export async function readAuctionIndex(house: number): Promise<{ snapT: number; ids: Map<number, [number, number]> } | null> {
  const hit = indexCache.get(house);
  const meta = hit && Date.now() - hit.checkedAt < META_TTL ? null : await getJson<Meta>(`meta-${house}.json`);
  if (hit && (!meta || meta.snapT === hit.snapT)) {
    hit.checkedAt = Date.now();
    return { snapT: hit.snapT, ids: hit.value };
  }
  const kept = lastState.get(house);
  const state = kept && meta && kept.snapT === meta.snapT ? kept : await getGzJson<HouseState>(`state-${house}.json.gz`);
  if (!state) return null;
  const ids = new Map<number, [number, number]>();
  for (let i = 0; i < state.a.id.length; i++) ids.set(state.a.id[i], [state.a.price[i], state.a.qty[i]]);
  indexCache.set(house, { snapT: state.snapT, value: ids, checkedAt: Date.now() });
  return { snapT: state.snapT, ids };
}

export const readSite = (house: number) => readOrRebuild(siteCache, house, `site-${house}.json.gz`);
export const readLadder = (house: number) => readOrRebuild(ladderCache, house, `ladder-${house}.json.gz`);
