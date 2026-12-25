// Server-only. Turns "this character still needs that item" into what to do
// about it: buy it, have a friend craft it, or run the place it drops
// (2026-12-23, from the site review: the pieces were all here, on five
// different pages).

import "server-only";
import { cleanAttune, dungeonStep, handInStep } from "./attunements";
import type { ListKind } from "./bisSlots";
import { itemPlaces } from "./collectionLog";
import guideSources from "./data/guide-sources.json";
import { LIST_COLUMNS, listOf, type ListRow } from "./trackedLists";
import { GEAR_SLOTS, sameKindSlots } from "./bisSlots";
import { toPurse } from "./currencies";
import { cleanOwned } from "./ownedGear";
import { encyclopedia } from "./encyclopedia";
import type { CraftInfo, Goal, GoalAction, GoalPlace, Person, PlaceStats, PlannerData } from "./goalTypes";
import { wingCleared, wingName } from "./instanceWings";
import { isWorldDrop, itemSourcesForever, longShot } from "./itemSources";
import { houseName, marketHouses } from "./marketCollector";
import { costToBuy, crafters, craftLine, craftProfits, getMarket, itemBasics, recipesMaking, suspiciousPrice, type Market } from "./marketView";
import { MAX_LEVEL } from "./progress";
import { MAX_SKILL } from "./professions";
import { reviewRuns, type ReviewRun } from "./runReview";
import { bossName } from "./foreverDungeons";
import { isReset } from "./runBosses";
import type { Role } from "./runRole";
import { supabase } from "./supabase";

const low = (s: string) => s.trim().toLowerCase();
const bare = (s: string) => low(s).replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");

// The encyclopedia's dungeon keys -> what runs call the place, where they differ
export const RUN_NAMES: Record<string, string> = {
  dme: "Dire Maul (East)",
  dmw: "Dire Maul (West)",
  dmn: "Dire Maul (North)",
  smgy: "Scarlet Monastery (Graveyard)",
  smlib: "Scarlet Monastery (Library)",
  smarm: "Scarlet Monastery (Armory)",
  smcath: "Scarlet Monastery (Cathedral)",
  shapers: "The Shaper's Terrace",
  barrow: "The Barrow Deeps",
};
// The encyclopedia doesn't mark these as raids
export const RAIDS = new Set(["barrow", "hyjal", "onyxia"]);
// A craft has to make at least this much to be worth suggesting (copper)
const MIN_PROFIT = 10000;

type At = { place: string; guide: string; raid: boolean };
let bossIndex: { bosses: Map<string, At>; quests: Map<string, At> } | null = null;

function whereabouts() {
  if (bossIndex) return bossIndex;
  const bosses = new Map<string, At>();
  const quests = new Map<string, At>();
  for (const d of encyclopedia().dungeons.values()) {
    const guide = `/encyclopedia/dungeon/${encodeURIComponent(d.key)}`;
    const place = RUN_NAMES[d.key] ?? d.name;
    const raid = d.raid || RAIDS.has(d.key);
    for (const b of d.bosses) {
      // Stratholme is one guide but two runs; the boss says which
      const at = { guide, raid, place: d.key === "strat" ? wingName("Stratholme", [{ name: b.name }]) : place };
      if (!bosses.has(bare(b.name))) bosses.set(bare(b.name), at);
    }
    for (const q of d.quests) quests.set(q.id, { guide, place, raid });
  }
  bossIndex = { bosses, quests };
  return bossIndex;
}

function stepFor(raw: unknown, faction: string | null): Person["step"] {
  const s = dungeonStep(cleanAttune(raw), faction);
  if (!s) return null;
  const guide = [...encyclopedia().dungeons.values()].find((d) => (RUN_NAMES[d.key] ?? d.name) === s.place);
  return { ...s, guide: guide ? `/encyclopedia/dungeon/${encodeURIComponent(guide.key)}` : "/encyclopedia/dungeons" };
}

async function whereFrom(itemId: number, faction: string | null): Promise<Pick<GoalAction, "at" | "vendor">> {
  const { sources } = await itemSourcesForever(itemId);
  const { bosses, quests } = whereabouts();
  const mine = sources.filter((s) => !s.faction || !faction || s.faction === faction);
  const v = mine.find((s) => s.kind === "vendor" && (s.copper || s.tokens));
  const vendor = v ? { name: v.name, zone: v.zone, copper: v.copper ?? null, tokens: v.tokens ?? null } : null;
  let best: GoalPlace | null = null;
  const world = mine.some(isWorldDrop);
  for (const s of mine) {
    if (s.kind !== "drop" || s.later || (world && longShot(s))) continue;
    const at = bosses.get(bare(s.name));
    if (!at) continue;
    if (!best || (s.chance ?? 0) > (best.chance ?? 0))
      best = { ...at, boss: s.name, quest: null, chance: s.chance, forever: !!s.forever, kills: null };
  }
  if (best) return { at: best, vendor };
  for (const s of mine) {
    const at = s.kind === "quest" ? quests.get(String(s.id)) : undefined;
    if (at) return { at: { ...at, boss: null, quest: s.name, chance: null, forever: false, kills: null }, vendor };
  }
  // Raid drops the tooltip doesn't place: the site's own raid loot list, then
  // the boss Wowhead's gear guides name (lib/data/guide-sources.json)
  const known = itemPlaces(itemId)[0];
  const named = (guideSources as unknown as Record<string, [string, string]>)[itemId];
  if (!vendor && (known || named))
    for (const d of encyclopedia().dungeons.values()) {
      const place = RUN_NAMES[d.key] ?? d.name;
      const boss = known ? (known.place === place ? known.boss : null) : d.key === named[0] ? named[1] : null;
      if (boss) return { at: { place, guide: `/encyclopedia/dungeon/${encodeURIComponent(d.key)}`, raid: d.raid || RAIDS.has(d.key), boss, quest: null, chance: null, forever: false, kills: null }, vendor };
    }
  return { at: null, vendor };
}

function killsOf(runs: ReviewRun[], character: string, boss: string): number {
  const who = low(character);
  let n = 0;
  for (const r of runs) {
    if (!r.data.group.some((p) => p.name && low(p.name) === who)) continue;
    if ((r.data.bosses ?? []).some((b) => b.kill && bare(bossName(b.name)) === bare(boss))) n++;
  }
  return n;
}

export async function marketFor(faction: string | null): Promise<Market | null> {
  const houses = marketHouses();
  const house = houses.find((h) => faction && low(houseName(h)).startsWith(low(faction)));
  return getMarket(house ?? null).catch(() => null);
}

type Who = Awaited<ReturnType<typeof crafters>>;

// Items that bind when made: a friend can't craft those for you
export async function bindsWhenMade(ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const { data } = await supabase.from("items").select("id, binding").in("id", ids);
  return new Set((data ?? []).filter((r) => /pick|acquire/i.test(r.binding ?? "")).map((r) => r.id as number));
}

function craftFor(m: Market, itemId: number, who: Who, bop: boolean, character: string | null): CraftInfo | null {
  const lines = recipesMaking(itemId)
    .map((r) => craftLine(m, r, who))
    .filter((l) => l !== null);
  if (!lines.length) return null;
  // One somebody here knows first, then the cheapest
  lines.sort((a, b) => Number(!a.crafters.length) - Number(!b.crafters.length) || (a.cost ?? Infinity) - (b.cost ?? Infinity));
  const l = lines[0];
  return {
    recipeId: l.recipe.id,
    prof: l.recipe.prof,
    cost: l.cost === null ? null : Math.round(l.cost),
    short: l.parts.filter((p) => p.got < p.qty).map((p) => ({ name: itemBasics(m, p.id).name, need: p.qty, got: p.got })),
    crafters: bop ? l.crafters.filter((c) => c.character === character) : l.crafters,
    bop,
  };
}

async function actionFor(itemId: number, faction: string | null, m: Market | null, who: Who, runs: ReviewRun[], character: string | null, bop: Set<number>): Promise<GoalAction> {
  const { at, vendor } = await whereFrom(itemId, faction);
  if (at?.boss && character) at.kills = killsOf(runs, character, at.boss);
  if (!m) return { buy: null, listed: 0, craft: null, at, vendor };
  const one = costToBuy(m, itemId, 1);
  const odd = one.got ? suspiciousPrice(m, itemId, one.cost) : null;
  return {
    buy: one.got && !odd ? one.cost : null,
    listed: m.site.items[itemId]?.r[4] ?? 0,
    craft: craftFor(m, itemId, who, bop.has(itemId), character),
    at,
    vendor,
  };
}

// What to do about each of these items, for one character
export async function goalActions(ids: number[], faction: string | null, character: string | null): Promise<Record<number, GoalAction>> {
  const [m, who, runs, bop] = await Promise.all([
    marketFor(faction),
    crafters(),
    character ? reviewRuns().catch(() => []) : Promise.resolve([]),
    bindsWhenMade(ids),
  ]);
  const out: Record<number, GoalAction> = {};
  await Promise.all(ids.map(async (id) => void (out[id] = await actionFor(id, faction, m, who, runs, character, bop))));
  return out;
}

// ---------------------------------------------------------------------
// The group planner
// ---------------------------------------------------------------------

const CAN_TANK = new Set(["Warrior", "Paladin", "Druid"]);
const CAN_HEAL = new Set(["Priest", "Paladin", "Druid", "Shaman"]);
const asRole = (s: string | null | undefined): Role | null =>
  !s ? null : /tank/i.test(s) ? "tank" : /heal/i.test(s) ? "healer" : /dps|damage/i.test(s) ? "dps" : null;

const median = (l: number[]) => {
  if (!l.length) return null;
  const s = [...l].sort((a, b) => a - b);
  const h = s.length >> 1;
  return Math.round(s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2);
};

function placeStats(runs: ReviewRun[]): PlaceStats[] {
  const by = new Map<string, ReviewRun[]>();
  for (const r of runs) by.set(r.instance, [...(by.get(r.instance) ?? []), r]);
  return [...by].map(([place, list]) => {
    // A run that skipped most of the place says nothing about how long it takes
    const most = Math.max(...list.map((r) => r.bosses_killed));
    const full = list.filter((r) => wingCleared(place, r.data.bosses) ?? (most > 0 && r.bosses_killed >= most * 0.7));
    const times = full.map((r) => r.duration_s).filter((t) => t > 0);
    const wipes = list.reduce((n, r) => n + (r.data.bosses ?? []).filter((b) => !b.kill && !isReset(b)).length, 0);
    return { place, runs: list.length, timed: times.length, median: median(times), fastest: times.length ? Math.min(...times) : null, wipes };
  });
}

type CharRow = ListRow & {
  id: string; name: string; class: string; level: number; user_id: string | null; faction: string | null; character_type: string | null;
  main_spec: string | null; main_role: string | null; off_role: string | null; money_copper: number | null;
  profiles: { display_name?: string } | null;
  character_professions: { profession: string; skill: number }[] | null;
  equipped_gear: { slot: string; item_id: number | null }[] | null;
};

async function build(kind: ListKind): Promise<PlannerData> {
  const [{ data, error }, runs, who] = await Promise.all([
    supabase
      .from("characters")
      .select(
        `id, name, user_id, faction, character_type, main_role, off_role, money_copper, purse:pvp->purse, attune:pvp->attune, owned:pvp->owned, profiles!user_id(display_name), character_professions(profession, skill), equipped_gear(slot, item_id), ${LIST_COLUMNS}`
      )
      .eq("hidden", false)
      .eq("level", MAX_LEVEL)
      .order("name"),
    reviewRuns(),
    crafters(),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as CharRow[];
  const markets = new Map<string, Market | null>();
  for (const f of new Set(rows.map((r) => r.faction ?? ""))) markets.set(f, await marketFor(f || null));

  const people = await Promise.all(
    rows.map(async (c): Promise<Person> => {
      const m = markets.get(c.faction ?? "") ?? null;
      const gear = c.equipped_gear ?? [];
      const owned = new Set(cleanOwned((c as { owned?: unknown }).owned));
      const has = (slot: string, id: number) => owned.has(id) || gear.some((g) => g.item_id === id && sameKindSlots(slot).includes(g.slot));
      const chosen = listOf(c, kind);
      const list = (chosen?.items ?? [])
        .filter((i) => !chosen!.suggested || (GEAR_SLOTS as readonly string[]).includes(i.slot))
        .map((i) => ({ slot: i.slot, itemId: i.id, name: i.name, color: i.color }));
      const missing = list.filter((g) => !has(g.slot, g.itemId));
      const bop = await bindsWhenMade(missing.map((g) => g.itemId));
      const goals: Goal[] = await Promise.all(missing.map(async (g) => ({ ...g, ...(await actionFor(g.itemId, c.faction, m, who, runs, c.name, bop)) })));
      const can: Role[] = ["dps"];
      if (CAN_HEAL.has(c.class)) can.unshift("healer");
      if (CAN_TANK.has(c.class)) can.unshift("tank");
      const roles = [...new Set([asRole(c.main_role), asRole(c.off_role)].filter((r): r is Role => r !== null))];
      const crafts = m
        ? (await craftProfits(m, { known: true, sort: "gold", limit: 400 }))
            .filter((l) => (l.profit ?? 0) >= MIN_PROFIT && l.crafters.some((x) => x.character === c.name))
            .slice(0, 3)
            .map((l) => ({ recipeId: l.recipe.id, itemId: l.made.id, name: l.made.name, color: l.made.color, icon: l.made.icon, prof: l.recipe.prof, cost: Math.round(l.cost ?? 0), profit: l.profit ?? 0, perDay: l.made.perDay }))
        : [];
      return {
        id: c.id,
        name: c.name,
        owner: c.profiles?.display_name ?? "Unknown",
        userId: c.user_id,
        cls: c.class,
        spec: c.main_spec,
        level: c.level,
        faction: c.faction,
        roles: roles.length ? roles : ["dps"],
        canBe: can,
        gold: c.money_copper ?? 0,
        purse: toPurse((c as { purse?: unknown }).purse),
        from: !chosen ? null : chosen.suggested ? "set" : "list",
        setName: chosen?.suggested ? chosen.name : null,
        worn: list.length - missing.length,
        total: list.length,
        goals,
        step: stepFor((c as { attune?: unknown }).attune, c.faction),
        handIn: handInStep(cleanAttune((c as { attune?: unknown }).attune), c.faction),
        skills: (c.character_professions ?? []).filter((p) => p.skill < MAX_SKILL).map((p) => ({ name: p.profession, skill: p.skill })).sort((a, b) => b.skill - a.skill),
        crafts,
      };
    })
  );
  const m = [...markets.values()].find(Boolean) ?? null;
  return { people, places: placeStats(runs), house: m?.houseName ?? null, snapT: m?.snapT ?? null };
}

// Shared by everyone for a couple of minutes, so opening the dashboard
// doesn't read it all again each time
const KEEP_MS = 2 * 60 * 1000;
const kept = new Map<ListKind, { at: number; data: Promise<PlannerData> }>();

export function plannerData(kind: ListKind = "prebis"): Promise<PlannerData> {
  const had = kept.get(kind);
  if (had && Date.now() - had.at < KEEP_MS) return had.data;
  const data = build(kind);
  const entry = { at: Date.now(), data };
  kept.set(kind, entry);
  data.catch(() => {
    if (kept.get(kind) === entry) kept.delete(kind);
  });
  return data;
}
