// Server-only. The rare drop history (2026-12-24, from the site review):
// blue or better items people here have looted, where from, and how rare
// each one is.
//
// Where the facts come from:
// - dungeons and raids: loot messages the addon recorded on runs
// - everywhere else: each character's own loot record (lib/findStore)
// - epics from before those: their activity posts
// - the chance: Wowhead's Forever number for that boss, else Classic's, and
//   only when the item is known to have come from it

import "server-only";
import { collectionLog, fullName, itemPlaces, placeLog, type CollectionLog, type LogPerson } from "./collectionLog";
import { charactersWithFinds, readFinds } from "./findStore";
import { sameBoss } from "./foreverDungeons";
import { encyclopedia } from "./encyclopedia";
import { changeStamp } from "./changeStamp";
import { inBatches } from "./inBatches";
import { stableCache } from "./stableCache";
import { itemLooks } from "./goldWallet";
import { wholePlace } from "./instanceWings";
import { itemSourcesForever, warmDrops } from "./itemSources";
import { normalizeLootStats, type LootFind } from "./lootStats";
import { costToBuy, getMarket, suspiciousPrice } from "./marketView";
import { lootByRun } from "./runAddon";
import { reviewRuns } from "./runReview";
import { supabase } from "./supabase";

export type RareDrop = {
  who: LogPerson;
  item: { id: number; name: string; color: string; icon: string | null };
  epic: boolean; // or legendary
  at: number;
  place: string | null;
  run: string | null;
  from: string | null; // the boss or mob
  chance: number | null; // percent a kill
  classic: boolean; // that's Classic's number
  kills: number | null; // recorded kills it took, counting this one
  worth: number | null; // cheapest on the Auction House now, in copper
  rare: boolean; // worth a place in the short list
};

// A blue counts as a rare drop at this chance or less
const RARE_AT = 10;
const low = (s: string) => s.trim().toLowerCase();
const QUALITY = { 3: "#0070dd", 4: "#a335ee", 5: "#ff8000" } as Record<number, string>;
// Everyone gets these: disenchanting and daily turn-ins
const common = (name: string, cls: string | null | undefined) => cls === "Trade Goods" || /\bShard$|^Sealed .+ Writ$/.test(name);

type Raw = { who: LogPerson; id: number | null; name: string; q: number; at: number; place: string | null; whole: string | null; run: string | null; from: string | null; npc: number | null };

// How many recorded kills since it last dropped for them, counting this one
function killsFor(log: CollectionLog, x: Raw): number | null {
  if (!x.whole || !x.id) return null;
  const then = { ...log, runs: log.runs.filter((r) => r.at < x.at && r.id !== x.run) };
  for (const { place } of itemPlaces(x.id)) {
    const p = log.places.find((q) => q.name === place);
    if (!p || wholePlace(p.name) !== x.whole) continue;
    const row = placeLog(then, p, x.who).filter((b) => b.name !== "Other drops" && x.from && sameBoss(b.name, x.from)).flatMap((b) => b.items.filter((i) => i.item.id === x.id))[0];
    if (row) return row.dry + 1;
  }
  return null;
}

// `whole` is false when some of it couldn't be read
async function build(): Promise<{ drops: RareDrop[]; whole: boolean }> {
  let whole = true;
  const [log, runs, m, { data: rows, error }, { data: posts }, withFinds] = await Promise.all([
    collectionLog(),
    reviewRuns(),
    getMarket(null).catch(() => null),
    supabase.from("characters").select("id, name, recent:loot_stats->recent").eq("hidden", false),
    supabase.from("activity_log").select("label, character_name, created_at").in("kind", ["item_looted", "item_won"]).order("created_at").limit(2000),
    charactersWithFinds().catch(() => null),
  ]);
  if (error) throw new Error(error.message);
  if (!m || !posts || !withFinds) whole = false;
  const people = new Map(log.people.map((p) => [low(p.name), p]));
  const all: Raw[] = [];

  const bosses = new Map(log.places.flatMap((p) => p.bosses.flatMap((b) => b.npc.map((n) => [n, b.name] as const))));
  const loot = lootByRun(runs);
  for (const r of runs) {
    const logs = [r, ...r.alsoLoggedBy];
    const s = loot.get(r.id)!;
    const names = [...new Set(logs.flatMap((l) => l.data.group.flatMap((p) => p.name ?? [])))];
    for (const g of s.got) {
      const who = g.q >= 3 ? people.get(low(fullName(names, g.who))) : null;
      if (!who) continue;
      // The addon notes the creature's id, and its name only sometimes
      const d = s.drops.filter((d) => (g.id ? d.id === g.id : low(d.item) === low(g.item)) && d.t <= g.t + 5).at(-1);
      const npc = d?.npc ?? null;
      const from = d?.src ?? (npc ? bosses.get(npc) ?? encyclopedia().npcs.get(npc)?.name ?? null : null);
      all.push({ who, id: g.id, name: g.item, q: g.q, at: g.t, place: r.instance, whole: wholePlace(r.instance), run: r.id, from, npc });
    }
  }

  // The same loot is in the character's own record too
  const seen = (who: LogPerson, name: string, at: number) => all.some((x) => x.who.id === who.id && low(x.name) === low(name) && Math.abs(x.at - at) <= 300);
  const own = await inBatches(rows as { id: string; name: string; recent: unknown }[], 8, async (c) => {
    const who = people.get(low(c.name));
    if (!who) return [];
    const kept = withFinds && !withFinds.has(c.id) ? [] : await readFinds(c.id).catch((e) => {
      console.error("finds:", e);
      whole = false;
      return [] as LootFind[];
    });
    const live = normalizeLootStats({ recent: c.recent })?.recent ?? [];
    return [...new Map([...kept, ...live].map((f) => [`${f.at}|${f.link}`, f])).values()].map((f) => ({ who, f }));
  });
  for (const { who, f } of own.flat()) {
    if (f.q === "green" || !f.at || (f.where !== "world" && seen(who, f.name, f.at))) continue;
    const place = f.zone ?? (f.where === "world" ? null : f.where === "raid" ? "A raid" : "A dungeon");
    all.push({ who, id: Number(/item:(\d+)/.exec(f.link)?.[1]) || null, name: f.name, q: f.q === "blue" ? 3 : f.q === "epic" ? 4 : 5, at: f.at, place, whole: null, run: null, from: null, npc: null });
  }

  // Posts name the zone, and go back further
  for (const p of (posts ?? []) as { label: string; character_name: string | null; created_at: string }[]) {
    const e = /^(.+?) (?:looted|won) (.+) \((Epic|Legendary)\)(?: in (.+?))?(?: \(in a group with .*)?$/.exec(p.label);
    const who = e && people.get(low(e[1]));
    if (!e || !who) continue;
    const at = Date.parse(p.created_at) / 1000;
    const had = all.filter((x) => x.who.id === who.id && low(x.name) === low(e[2])).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (had && Math.abs(had.at - at) < 86400) {
      if (!had.run && (!had.place || /^A (raid|dungeon)$/.test(had.place)) && e[4]) had.place = e[4];
    } else all.push({ who, id: null, name: e[2], q: e[3] === "Epic" ? 4 : 5, at, place: e[4] ?? null, whole: null, run: null, from: null, npc: null });
  }

  // Ids for the ones only known by name, and what kind of item each is
  const unnamed = [...new Set(all.flatMap((x) => (x.id ? [] : [x.name])))];
  if (unnamed.length) {
    const { data } = await supabase.from("items").select("id, name").eq("hidden", false).in("name", unnamed.slice(0, 200));
    for (const x of all) x.id ??= (data ?? []).find((d) => low(d.name) === low(x.name))?.id ?? null;
  }
  const ids = [...new Set(all.flatMap((x) => x.id ?? []))];
  const kinds = new Map<number, string | null>();
  const quest = new Set<number>(); // everyone on the quest gets one
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("items").select("id, item_class, tooltip").in("id", ids.slice(i, i + 200));
    for (const d of data ?? []) {
      kinds.set(d.id, d.item_class);
      if (d.item_class === "Quest" || (Array.isArray(d.tooltip) && d.tooltip.includes("Quest Item"))) quest.add(d.id);
    }
  }
  const fromBoss = [...new Set(all.flatMap((x) => (x.id && x.from && !common(x.name, kinds.get(x.id)) ? [x.id] : [])))];
  await warmDrops(fromBoss);
  const [looks, sources] = await Promise.all([itemLooks(ids, m), inBatches(fromBoss, 12, async (id) => [id, (await itemSourcesForever(id)).sources] as const).then((l) => new Map(l))]);

  const drops = all
    .filter((x) => x.q >= 4 || !x.id || !quest.has(x.id))
    .map((x): RareDrop => {
      const look = x.id ? looks.get(x.id) : undefined;
      const src = x.id && x.from ? sources.get(x.id)?.find((s) => s.kind === "drop" && s.chance && ((x.npc && s.id === x.npc) || low(s.name) === low(x.from!))) ?? sources.get(x.id)?.find((s) => s.kind === "drop" && s.chance && sameBoss(s.name, x.from!)) : undefined;
      const chance = src?.chance ?? null;
      const plain = common(x.name, x.id ? kinds.get(x.id) : null);
      const rare = x.q >= 4 || (!plain && (chance !== null ? chance <= RARE_AT : x.whole === null && x.place !== "A dungeon" && x.place !== "A raid"));
      const price = m && x.id ? costToBuy(m, x.id, 1) : null;
      return {
        who: x.who,
        item: { id: x.id ?? 0, name: x.name, color: QUALITY[x.q] ?? "#ffffff", icon: look?.icon && !/\/unknown_/.test(look.icon) ? look.icon : null },
        epic: x.q >= 4,
        at: x.at,
        place: x.place,
        run: x.run,
        from: x.from,
        chance,
        classic: !!src && !src.forever,
        kills: rare && chance !== null ? killsFor(log, x) : null,
        worth: price?.got && !suspiciousPrice(m!, x.id!, price.cost) ? price.cost : null,
        rare,
      };
    })
    .sort((a, b) => b.at - a.at);
  return { drops, whole };
}

// Kept until something changes (lib/changeStamp), for every server copy.
// Prices move on their own, so it's also renewed in the background.
const saved = stableCache(
  "rare-drops-1",
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (stamp: string) => {
    const got = await build();
    if (!got.whole) throw new Partial(got.drops); // not saved
    return got.drops;
  },
  30 * 60
);
class Partial extends Error {
  constructor(readonly drops: RareDrop[]) {
    super("some drops couldn't be read");
  }
}

const KEEP_MS = 5 * 60 * 1000;
let kept: { at: number; stamp: string | null; data: Promise<RareDrop[]> } | null = null;

export async function rareDrops(): Promise<RareDrop[]> {
  const stamp = await changeStamp().catch((e) => (console.error("change stamp:", e), null));
  if (kept && kept.stamp === stamp && Date.now() - kept.at < KEEP_MS) return kept.data;
  const data = stamp
    ? saved(stamp).catch((e) => {
        if (e instanceof Partial) return e.drops;
        throw e;
      })
    : build().then((x) => x.drops);
  const entry = { at: Date.now(), stamp, data };
  kept = entry;
  data.catch(() => {
    if (kept === entry) kept = null;
  });
  return data;
}
