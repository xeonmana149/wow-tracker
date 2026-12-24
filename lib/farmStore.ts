// Server-only. An account's farming trips (sent by Forever Gold, see
// lib/marketUser.ts) with what they've added on the site: a route, a goal,
// trips taken off the page and whether friends may see how places pay. That
// part is one small private file per account, farming/<user id>.json, so an
// upload from the game can never write over it.

import "server-only";
import { byPlace, NO_TAG, tripKey, type FarmChange, type FarmGoal, type FarmView, type FriendPlace, type Trip, type TripTag } from "./farming";
import { foldSales, NO_SALES, settle, type SalesFile } from "./farmSales";
import { itemLooks } from "./goldWallet";
import { getJson, getJsonOrThrow, putJson } from "./marketStore";
import { readUser, type OpenTrip, type UserFile } from "./marketUser";
import { getMarket } from "./marketView";
import { supabase } from "./supabase";

type Extra = { v: 1; share: boolean; tags: Record<string, TripTag>; removed: string[] };
const file = (user: string) => `farming/${user}.json`;
const MAX_KEPT = 400;
// Kept apart from the account's main file, which many pages read
const salesFile = (user: string) => `farming/${user}.sales.json`;
const LISTED_FOR = 48 * 3600; // the longest an auction runs

// Called with each upload from the tray app
export async function saveSales(user: string, data: unknown): Promise<void> {
  if (!(data as { sales?: unknown })?.sales) return;
  const next = foldSales(((await getJsonOrThrow(salesFile(user))) as SalesFile | null) ?? NO_SALES, data);
  if (next) await putJson(salesFile(user), next);
}

// What they had up for sale, or sold with the gold still on its way, when
// their auctions were last read
function listed(f: UserFile | null): [number, number][] {
  const now = Date.now() / 1000;
  return Object.values(f?.chars ?? {}).flatMap(({ auctions: a }) =>
    a ? a.list.filter((x) => x.st <= 1 && a.t + (x.tl ?? LISTED_FOR) > now).map((x): [number, number] => [x.item, x.q]) : []
  );
}

async function readExtra(user: string): Promise<Extra> {
  const raw = (await getJsonOrThrow(file(user))) as Extra | null;
  if (raw === null) return { v: 1, share: false, tags: {}, removed: [] };
  if (raw.v !== 1 || typeof raw.tags !== "object" || !Array.isArray(raw.removed)) throw new Error("farming file is damaged");
  return raw;
}

const tripsOf = (f: UserFile | null, x: Extra): Trip[] =>
  (f?.sessions ?? []).map((s) => ({ ...s, key: tripKey(s), tag: x.tags[tripKey(s)] ?? NO_TAG, real: null })).filter((t) => !x.removed.includes(t.key));

// Sessions worth saving that haven't been
const unsaved = (f: UserFile | null): OpenTrip[] => (f?.open ?? []).filter((o) => o.secs >= 600 && o.v > 0);
export const farmOpen = async (user: string) => unsaved(await readUser(user));

// Someone's own trips, without the ones they took off the page
export const tripsFor = async (user: string) => tripsOf(await readUser(user), await readExtra(user));

// How places pay for everyone else who shares it. Hidden accounts never show.
async function friendPlaces(me: string): Promise<FriendPlace[]> {
  const { data, error } = await supabase.from("characters").select("user_id, profiles!user_id(display_name)").eq("hidden", false);
  if (error) throw new Error(error.message);
  const names = new Map<string, string>();
  for (const c of (data ?? []) as unknown as { user_id: string | null; profiles: { display_name?: string } | null }[])
    if (c.user_id && c.user_id !== me && c.profiles?.display_name) names.set(c.user_id, c.profiles.display_name);
  const all = await Promise.all(
    [...names].map(async ([id, player]) => {
      const x = await readExtra(id);
      if (!x.share) return [];
      return byPlace(tripsOf(await readUser(id), x)).flatMap((p) => (p.rate === null ? [] : [{ player, place: p.place, route: p.route, trips: p.counted, rate: p.rate }]));
    })
  );
  return all.flat().sort((a, b) => b.rate - a.rate);
}

export async function farmView(user: string): Promise<FarmView> {
  const [f, x, sales, friends] = await Promise.all([
    readUser(user),
    readExtra(user),
    getJson<SalesFile>(salesFile(user)),
    // Your own trips are still worth showing without these
    friendPlaces(user).catch((e) => {
      console.error("friends' farming:", e);
      return [];
    }),
  ]);
  // Matched over every trip, so ones taken off the page keep their own sales
  const all = tripsOf(f, { ...x, removed: [] });
  const real = settle(all, sales ?? NO_SALES, listed(f));
  const trips = all.filter((t) => !x.removed.includes(t.key)).map((t) => ({ ...t, real: real.trips.get(t.key) ?? null }));
  const best = real.items.slice(0, 15);
  const ids = [...new Set([...trips.flatMap((t) => (t.items ?? t.top ?? []).map(([id]) => id)), ...best.map((i) => i.id)])];
  const looks = ids.length ? await itemLooks(ids, await getMarket(null).catch(() => null)) : new Map();
  return { setup: f !== null, trips, open: unsaved(f), places: byPlace(trips), items: Object.fromEntries(looks), sales: best, share: x.share, friends };
}

// False when there's no such trip
export async function changeFarm(user: string, c: FarmChange): Promise<boolean> {
  const x = await readExtra(user);
  if (c.do === "share") {
    await putJson(file(user), { ...x, share: c.on });
    return true;
  }
  const f = await readUser(user);
  const known = new Set((f?.sessions ?? []).map(tripKey));
  if (!known.has(c.key)) return false;
  const tags = Object.fromEntries(Object.entries(x.tags).filter(([k]) => known.has(k) && k !== c.key));
  if (c.do === "tag" && (c.route || c.goal)) tags[c.key] = { route: c.route || null, goal: (c.goal as FarmGoal) || null };
  const removed = c.do === "remove" ? [...x.removed.filter((k) => k !== c.key), c.key].slice(-MAX_KEPT) : x.removed;
  await putJson(file(user), { ...x, tags, removed });
  return true;
}
