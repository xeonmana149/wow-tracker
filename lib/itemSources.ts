// Server-only. Where a piece of gear comes from, for the Pre-BiS card:
// lib/data/item-sources.json (scripts/build-item-sources.mjs; drop chances
// are vmangos Classic's), else the place classicwowforever.com's BiS lists
// file it under (lib/bisLists.json "places", for Forever's own items).
// Wowhead's Forever tooltip names an item's main drop and its chance on
// Forever; that one replaces the Classic numbers (wowheadDrop below).

import sourceData from "./data/item-sources.json";
import vendorData from "./data/vendor-sources.json";
import bis from "./bisLists.json";

import type { PrebisSource } from "./bisSlots";
import { stableCache } from "./stableCache";
import { seenCosts } from "./vendorCosts";

export type SourceKind = PrebisSource["kind"];
export type ItemSource = PrebisSource;

const KINDS: Record<string, SourceKind> = { d: "drop", q: "quest", v: "vendor", o: "object", c: "crafted", x: "container" };
// Wowhead pages for each kind of source (crafted's id is the recipe spell)
const PAGE: Partial<Record<SourceKind, string>> = { drop: "npc", vendor: "npc", quest: "quest", object: "object", container: "item", crafted: "spell" };

type Raw = { n: number; s: [string, number, string, string, number | null, string?][] };
const data = sourceData as unknown as Record<string, Raw>;
const places = ((bis as unknown as { places?: Record<string, string> }).places ?? {}) as Record<string, string>;

// Forever's dungeon set and Undermine vendors, which Classic's data doesn't
// have (2026-12-23, "source unknown" on the Soulforge pieces). To add a
// vendor, copy what its Wowhead page sells into lib/data/vendor-sources.json.
const vendors = vendorData as unknown as {
  currency: string;
  vendors: Record<string, [string, string, "Alliance" | "Horde" | null]>;
  items: Record<string, { v: number[]; c?: number; t?: number }>;
};

function vendorSources(id: number): ItemSource[] {
  const sold = vendors.items[id];
  return (sold?.v ?? []).map((v) => {
    const [name, zone, faction] = vendors.vendors[v];
    return {
      kind: "vendor" as const, id: v, name, zone, chance: null, faction,
      url: `https://www.wowhead.com/forever/npc=${v}`,
      ...(sold.c ? { copper: sold.c } : {}),
      ...(sold.t ? { tokens: [{ n: sold.t, name: vendors.currency }] } : {}),
    };
  });
}

// With the prices the addon has read in the game, which replace the ones above
export async function vendorsFor(id: number): Promise<ItemSource[]> {
  const seen = (await seenCosts().catch(() => null))?.[id] ?? [];
  const old = vendorSources(id).filter((v) => !seen.some((s) => s.npc === v.id));
  return [
    ...seen.map((s) => ({
      kind: "vendor" as const, id: s.npc, name: s.vendor, zone: s.zone, chance: null, faction: s.side,
      url: `https://www.wowhead.com/forever/npc=${s.npc}`, ...(s.copper ? { copper: s.copper } : {}), tokens: s.price,
    })),
    ...old,
  ];
}

// Everything sold for a currency, by the currency's name
export async function currencyShop(): Promise<Map<string, { id: number; v: ItemSource }[]>> {
  const ids = new Set([...Object.keys(vendors.items).filter((i) => vendors.items[i].t), ...Object.keys(await seenCosts().catch(() => ({})))].map(Number));
  const out = new Map<string, { id: number; v: ItemSource }[]>();
  for (const id of ids)
    for (const v of await vendorsFor(id)) for (const p of v.tokens ?? []) out.set(p.name, [...(out.get(p.name) ?? []), { id, v }]);
  return out;
}

// Classic's tables include raids and events Forever hasn't opened (2026-12-24:
// Destiny was put down to an Ahn'Qiraj war boss instead of a world drop).
// Take a raid out of here when it opens (lib/roadmap.ts has the dates).
const CLOSED = /Molten Core|Blackwing Lair|Zul'Gurub|Ahn'Qiraj|Naxxramas/;
// Those the tables give no raid for
const CLOSED_NPCS = new Set([
  11502, 11583, 14515, 15517, 15989, // Ragnaros, Nefarian, Arlokk, Ouro, Sapphiron
  15082, 15083, 15084, 15085, // Zul'Gurub's Edge of Madness
  15740, 15741, 15742, 15807, 15810, 15811, 15812, 15813, 15818, // the Ahn'Qiraj war
  14693, 14697, 16143, 16379, 16380, 16783, 16784, 16785, // the Scourge invasion and Naxxramas
]);
// "Fel Iron Chest" and the like are from the expansion after Classic
const CLOSED_THINGS = /Ahn'Qiraj War Effort|Fel Iron|Adamantite|Khorium/;
const closed = (s: ItemSource) =>
  CLOSED.test(s.zone) || (s.kind === "drop" && CLOSED_NPCS.has(s.id)) || ((s.kind === "object" || s.kind === "container") && CLOSED_THINGS.test(s.name));

export const isWorldDrop = (s: ItemSource) => s.kind === "drop" && s.name === "World drop";
const WORTH_FARMING = 5; // percent
// A drop too rare to go after when the item also drops all over the world
export const longShot = (s: ItemSource) => (s.kind === "drop" || s.kind === "object" || s.kind === "container") && !isWorldDrop(s) && (s.chance ?? 0) < WORTH_FARMING;

// What's open now, with "World drop" ahead of the long shots
function arrange(all: ItemSource[]): ItemSource[] {
  const open = all.filter((s) => !closed(s));
  if (!open.length) return all.map((s) => ({ ...s, later: true as const }));
  const world = open.find(isWorldDrop);
  return world ? [...open.filter((s) => s !== world && !longShot(s)), world, ...open.filter(longShot)] : open;
}

export function itemSources(id: number): { sources: ItemSource[]; more: number; place: string | null } {
  const raw = data[id];
  const sources = (raw?.s ?? []).map(([k, sid, name, zone, chance, side]) => {
    const kind = KINDS[k] ?? "drop";
    return { kind, id: sid, name, zone, chance, url: PAGE[kind] && sid ? `https://www.wowhead.com/forever/${PAGE[kind]}=${sid}` : null, faction: side === "A" ? ("Alliance" as const) : side === "H" ? ("Horde" as const) : null };
  });
  return { sources: arrange([...vendorSources(id), ...sources]), more: raw ? raw.n - sources.length : 0, place: places[id] ?? null };
}

const WEEK = 7 * 24 * 3600;
const decode = (t: string) => t.replace(/<[^>]+>/g, "").replace(/&#0?39;|&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();

// "Dropped by: X" and "Drop Chance: N%" from Wowhead's Forever tooltip
type Drop = { name: string; chance: number | null } | null;
async function askDrop(id: number): Promise<Drop> {
  const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { next: { revalidate: WEEK } });
  if (!res.ok) throw new Error(`Wowhead ${id}: HTTP ${res.status}`);
  const tip = String(((await res.json()) as { tooltip?: string }).tooltip ?? "");
  const by = tip.match(/whtt-droppedby">Dropped by: ([\s\S]*?)<\/div>/);
  if (!by) return null;
  const chance = tip.match(/whtt-dropchance">Drop Chance: ([\d.]+)%/);
  return { name: decode(by[1]), chance: chance ? Number(chance[1]) : null };
}

// Answers this server copy has had, so a page asking about many items (or
// the same ones again) doesn't look each up on its own
const REMEMBER = 6 * 3600 * 1000;
const drops = new Map<number, { at: number; drop: Drop }>();
const remembered = (id: number) => {
  const d = drops.get(id);
  return d && Date.now() - d.at < REMEMBER ? d : null;
};

export async function wowheadDrop(id: number): Promise<Drop> {
  const had = remembered(id);
  if (had) return had.drop;
  try {
    const drop = await askDrop(id);
    drops.set(id, { at: Date.now(), drop });
    return drop;
  } catch {
    return null;
  }
}

// Many at once, kept together as one saved answer (2026-12-24: over a hundred
// separate lookups made the collection pages take seconds on a new server).
// Throws if any fails, so a gap is never saved.
const manyDrops = stableCache(
  "wowhead-drops-1",
  async (ids: string): Promise<[number, Drop][]> => {
    const list = ids.split(",").map(Number);
    const out: [number, Drop][] = [];
    for (let i = 0; i < list.length; i += 12) out.push(...(await Promise.all(list.slice(i, i + 12).map(async (id): Promise<[number, Drop]> => [id, await askDrop(id)]))));
    return out;
  },
  WEEK
);

// Call before asking about many items; anything it can't get is asked for
// one by one as before
export async function warmDrops(ids: number[]): Promise<void> {
  const want = [...new Set(ids)].filter((id) => id > 0 && !remembered(id)).sort((a, b) => a - b);
  if (want.length < 2) return;
  try {
    for (const [id, drop] of await manyDrops(want.join(","))) drops.set(id, { at: Date.now(), drop });
  } catch (e) {
    console.error(`drop chances: ${e}`);
  }
}

// The sources with Wowhead's Forever drop put first (the same mob's Classic
// entry, which has its zone and link, is folded into it)
export async function itemSourcesForever(id: number) {
  const [plain, drop, sold] = [itemSources(id), await wowheadDrop(id), await vendorsFor(id)];
  const base = { ...plain, sources: [...sold, ...plain.sources.filter((s) => s.kind !== "vendor" || !sold.some((v) => v.id === s.id))] };
  if (!drop) return { ...base, sources: base.sources.some((s) => s.later) ? base.sources : arrange(base.sources) };
  const same = base.sources.find((s) => s.kind === "drop" && s.name.toLowerCase() === drop.name.toLowerCase());
  const top: ItemSource = {
    kind: "drop",
    id: same?.id ?? 0,
    name: drop.name,
    zone: same?.zone || base.place || base.sources.find((s) => s.zone)?.zone || "",
    chance: drop.chance,
    url: same?.url ?? null,
    faction: null,
    forever: true,
  };
  return { ...base, sources: arrange([top, ...base.sources.filter((s) => s !== same).map((s) => ({ ...s, later: undefined }))]) };
}
