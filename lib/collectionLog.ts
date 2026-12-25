// Server-only. The collection log (2026-12-23, from the site review): for
// each dungeon and raid, every boss drop, whether anyone here has seen it,
// who has it, and how many kills it has been since it last dropped.
//
// Where the facts come from:
// - what a boss can drop: the encyclopedia; for the raids, Wowhead's Forever
//   pages (lib/data/raid-loot.json), which name some fights by an NPC in them
// - seen, received and won: loot windows, rolls and loot messages the addon
//   recorded on runs, plus the loot history and gear on each character
// - kills: only counted when loot from that boss was recorded on that run.
//   A kill nobody's addon watched can't say what didn't drop.

import "server-only";
import raidLoot from "./data/raid-loot.json";
import { encyclopedia } from "./encyclopedia";
import { sameBoss } from "./foreverDungeons";
import { RAIDS, RUN_NAMES } from "./goals";
import { wholePlace, wingName } from "./instanceWings";
import { placeSlug } from "./placeSlug";
import { lootByRun } from "./runAddon";
import { reviewRuns } from "./runReview";
import { cleanOwned } from "./ownedGear";
import { supabase } from "./supabase";

export type LogItem = { id: number; name: string; quality: number; slot: string | null; icon: string | null };
export type LogBoss = { name: string; npc: number[]; loot: LogItem[] };
// key: the address of its page. run: what runs call the place
export type LogPlace = { key: string; name: string; level: string | null; top: number; raid: boolean; bosses: LogBoss[]; other: LogItem[] };
export type LogPerson = { id: string; name: string; cls: string; level: number };
export type Have = { equipped: boolean; won: boolean; at: number | null };
// One run as the log sees it: who was there, what was seen, whose loot was watched
type LogRun = { id: string; at: number; whole: string; group: Set<string>; seen: Set<number>; killed: string[]; npcs: Set<number> };
export type CollectionLog = { places: LogPlace[]; people: LogPerson[]; have: Map<string, Map<number, Have>>; runs: LogRun[]; since: number | null };

const low = (s: string) => s.trim().toLowerCase();
const bare = (s: string) => low(s).replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");

// The game often gives a first name only; the group says whose it is
export function fullName(names: string[], n: string): string {
  if (names.some((g) => low(g) === low(n))) return n;
  const starts = names.filter((g) => low(g.split(" ")[0]) === low(n));
  return starts.length === 1 ? starts[0] : n;
}

type RawLoot = [number, string, number, string | null];
const RAID_LOOT = raidLoot as unknown as Record<string, { bosses: { name: string; npc: number[]; loot: RawLoot[] }[]; other: RawLoot[] }>;

let placeList: LogPlace[] | null = null;

export const logPlaces = () => places();

function places(): LogPlace[] {
  if (placeList) return placeList;
  const E = encyclopedia();
  const raw = ([id, name, quality, slot]: RawLoot): LogItem => {
    const it = E.items.get(id);
    return { id, name, quality, slot: slot ?? it?.slot ?? null, icon: it?.icon ?? null };
  };
  const out: LogPlace[] = [];
  for (const d of E.dungeons.values()) {
    const base = {
      level: d.level,
      top: Math.max(0, ...(d.level ?? "").split(/\D+/).map(Number)),
      raid: d.raid || RAIDS.has(d.key),
    };
    const known = RAID_LOOT[d.key];
    const bosses: LogBoss[] = known
      ? known.bosses.map((b) => ({ ...b, loot: b.loot.map(raw) }))
      : d.bosses.map((b) => ({
          name: b.name,
          npc: b.npc ? [Number(b.npc.id)] : [],
          // Greens and better: the rest is vendor trash and quest pieces
          loot: b.loot.flatMap((r) => {
            const it = E.items.get(Number(r.id));
            if (!it || it.unavailable || (it.quality ?? 0) < 2) return [];
            return [{ id: it.id, name: it.name, quality: it.quality ?? 2, slot: it.slot, icon: it.icon }];
          }),
        }));
    const name = RUN_NAMES[d.key] ?? d.name;
    // Stratholme is one guide but two runs; the boss says which
    const parts = new Map<string, LogBoss[]>();
    for (const b of bosses) {
      const wing = d.key === "strat" ? wingName("Stratholme", [{ name: b.name }]) : name;
      // The Courier spawns on the Live side and isn't in that list
      const at = wing === "Stratholme" ? "Stratholme (Live)" : wing;
      parts.set(at, [...(parts.get(at) ?? []), b]);
    }
    for (const [at, list] of parts) out.push({ ...base, key: placeSlug(at), name: at, bosses: list, other: (known?.other ?? []).map(raw) });
  }
  return (placeList = out);
}

export function placeItems(p: LogPlace): LogItem[] {
  const all = new Map<number, LogItem>();
  for (const it of [...p.bosses.flatMap((b) => b.loot), ...p.other]) all.set(it.id, it);
  return [...all.values()];
}

// The bosses that drop an item, with the dungeon (or wing) each is in
export const itemPlaces = (id: number): { place: string; boss: string }[] =>
  places().flatMap((p) => p.bosses.filter((b) => b.loot.some((l) => l.id === id)).map((b) => ({ place: p.name, boss: b.name })));

type CharRow = {
  id: string; name: string; class: string; level: number;
  equipped_gear: { item_id: number | null }[] | null;
  owned: unknown;
  recent: { at?: number; link?: string }[] | null;
};

async function build(): Promise<CollectionLog> {
  const [{ data, error }, reviewed] = await Promise.all([
    supabase.from("characters").select("id, name, class, level, equipped_gear(item_id), owned:pvp->owned, recent:loot_stats->recent").eq("hidden", false).order("level", { ascending: false }).order("name"),
    reviewRuns(),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as CharRow[];

  const have = new Map<string, Map<number, Have>>();
  const mark = (who: string, id: number, got: Partial<Have>) => {
    const mine = have.get(low(who));
    if (!mine) return;
    const was = mine.get(id);
    mine.set(id, {
      equipped: !!(was?.equipped || got.equipped),
      won: !!(was?.won || got.won),
      at: was?.at && got.at ? Math.min(was.at, got.at) : was?.at ?? got.at ?? null,
    });
  };
  for (const c of rows) {
    have.set(low(c.name), new Map());
    for (const g of c.equipped_gear ?? []) if (g.item_id) mark(c.name, g.item_id, { equipped: true });
    for (const id of cleanOwned(c.owned)) mark(c.name, id, {});
    for (const r of Array.isArray(c.recent) ? c.recent : []) {
      const id = Number(/item:(\d+)/.exec(r.link ?? "")?.[1]);
      if (id) mark(c.name, id, { at: r.at ?? null });
    }
  }

  // Loot recorded without an item id is matched by name, and so is an item
  // with an id for each faction (Head of Onyxia)
  const idOf = new Map<string, number>();
  for (const p of places()) for (const it of placeItems(p)) if (!idOf.has(low(it.name))) idOf.set(low(it.name), it.id);

  const known = new Set(places().flatMap((p) => placeItems(p).map((i) => i.id)));
  const loot = lootByRun(reviewed);
  const runs: LogRun[] = [];
  let since: number | null = null;
  for (const r of reviewed) {
    const logs = [r, ...r.alsoLoggedBy];
    const m = loot.get(r.id)!;
    const at = Date.parse(r.started_at) / 1000;
    const seen = new Set<number>();
    const npcs = new Set<number>();
    const id = (x: { id: number | null; item: string }) =>
      x.id && known.has(x.id) ? x.id : idOf.get(low(x.item)) ?? x.id;
    const names = [...new Set(logs.flatMap((l) => l.data.group.flatMap((p) => p.name ?? [])))];
    const full = (n: string) => fullName(names, n);
    for (const x of [...m.drops, ...m.rolls, ...m.got]) {
      const i = id(x);
      if (i) seen.add(i);
    }
    for (const x of m.drops) if (x.npc) npcs.add(x.npc);
    for (const x of m.got) {
      const i = id(x);
      if (i) mark(full(x.who), i, { at: x.t });
    }
    for (const x of m.rolls) {
      const i = id(x);
      if (i && x.winner) mark(full(x.winner), i, { won: true, at: x.t });
    }
    if (seen.size && (since === null || at < since)) since = at;
    runs.push({
      id: r.id,
      at,
      whole: bare(wholePlace(r.instance)),
      group: new Set(names.map(low)),
      seen,
      npcs,
      killed: [...new Set(logs.flatMap((l) => (l.data.bosses ?? []).filter((b) => b.kill).map((b) => b.name)))],
    });
  }
  runs.sort((a, b) => b.at - a.at);

  return {
    places: places(),
    people: rows.map((c) => ({ id: c.id, name: c.name, cls: c.class, level: c.level })),
    have,
    runs,
    since,
  };
}

export const haveOf = (log: CollectionLog, name: string) => log.have.get(low(name)) ?? new Map<number, Have>();

const runsAt = (log: CollectionLog, p: LogPlace) => log.runs.filter((r) => r.whole === bare(wholePlace(p.name)));

export type Progress = { total: number; seen: number; have: number };

// How far along the group is, and one character when there is one
export function progress(log: CollectionLog, p: LogPlace, person: LogPerson | null): Progress {
  const items = placeItems(p);
  const runs = runsAt(log, p);
  const mine = person ? haveOf(log, person.name) : null;
  const held = (id: number) => [...log.have.values()].some((h) => h.has(id));
  return {
    total: items.length,
    seen: items.filter((i) => held(i.id) || runs.some((r) => r.seen.has(i.id))).length,
    have: items.filter((i) => (mine ? mine.has(i.id) : held(i.id))).length,
  };
}

export type ItemLog = {
  item: LogItem;
  // Times it dropped, and the newest run it did on
  seen: number;
  last: { run: string; at: number } | null;
  // Watched kills of its boss since it last dropped (all of them if it hasn't)
  dry: number;
  owners: (Have & { person: LogPerson })[];
};
// newest: the latest watched kill
export type BossLog = { name: string; kills: number; watched: number; newest: { run: string; at: number } | null; items: ItemLog[] };

// One place in full. With a person, kills and drops are the ones they were there for.
export function placeLog(log: CollectionLog, p: LogPlace, person: LogPerson | null): BossLog[] {
  const runs = runsAt(log, p).filter((r) => !person || r.group.has(low(person.name)));
  const owners = (id: number) =>
    log.people.flatMap((x) => {
      const h = haveOf(log, x.name).get(id);
      return h ? [{ ...h, person: x }] : [];
    });
  // Items more than one boss here drops don't say whose loot was watched
  const shared = new Map<number, number>();
  for (const b of p.bosses) for (const i of b.loot) shared.set(i.id, (shared.get(i.id) ?? 0) + 1);
  const row = (item: LogItem, watched: LogRun[]): ItemLog => {
    const drops = runs.filter((r) => r.seen.has(item.id));
    return {
      item,
      seen: drops.length,
      last: drops[0] ? { run: drops[0].id, at: drops[0].at } : null,
      dry: drops[0] ? watched.filter((r) => r.at > drops[0].at).length : watched.length,
      owners: owners(item.id),
    };
  };
  const out = p.bosses.map((b): BossLog => {
    const kills = runs.filter((r) => r.killed.some((k) => sameBoss(b.name, k)));
    const watched = kills.filter((r) => b.npc.some((n) => r.npcs.has(n)) || b.loot.some((i) => shared.get(i.id) === 1 && r.seen.has(i.id)));
    return { name: b.name, kills: kills.length, watched: watched.length, newest: watched[0] ? { run: watched[0].id, at: watched[0].at } : null, items: b.loot.map((i) => row(i, watched)) };
  });
  if (p.other.length) out.push({ name: "Other drops", kills: 0, watched: 0, newest: null, items: p.other.map((i) => ({ ...row(i, runs), dry: 0 })) });
  return out.filter((b) => b.items.length);
}

// Shared by everyone for a couple of minutes, like the planner
const KEEP_MS = 2 * 60 * 1000;
let kept: { at: number; data: Promise<CollectionLog> } | null = null;

export function collectionLog(): Promise<CollectionLog> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.data;
  const data = build();
  const entry = { at: Date.now(), data };
  kept = entry;
  data.catch(() => {
    if (kept === entry) kept = null;
  });
  return data;
}
