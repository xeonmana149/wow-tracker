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
      ...(sold.t ? { tokens: { n: sold.t, name: vendors.currency } } : {}),
    };
  });
}

export function itemSources(id: number): { sources: ItemSource[]; more: number; place: string | null } {
  const raw = data[id];
  const sources = (raw?.s ?? []).map(([k, sid, name, zone, chance, side]) => {
    const kind = KINDS[k] ?? "drop";
    return { kind, id: sid, name, zone, chance, url: PAGE[kind] && sid ? `https://www.wowhead.com/forever/${PAGE[kind]}=${sid}` : null, faction: side === "A" ? ("Alliance" as const) : side === "H" ? ("Horde" as const) : null };
  });
  return { sources: [...vendorSources(id), ...sources], more: raw ? raw.n - sources.length : 0, place: places[id] ?? null };
}

const WEEK = 7 * 24 * 3600;
const decode = (t: string) => t.replace(/<[^>]+>/g, "").replace(/&#0?39;|&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();

// "Dropped by: X" and "Drop Chance: N%" from Wowhead's Forever tooltip
export async function wowheadDrop(id: number): Promise<{ name: string; chance: number | null } | null> {
  try {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { next: { revalidate: WEEK } });
    if (!res.ok) return null;
    const tip = String(((await res.json()) as { tooltip?: string }).tooltip ?? "");
    const by = tip.match(/whtt-droppedby">Dropped by: ([\s\S]*?)<\/div>/);
    if (!by) return null;
    const chance = tip.match(/whtt-dropchance">Drop Chance: ([\d.]+)%/);
    return { name: decode(by[1]), chance: chance ? Number(chance[1]) : null };
  } catch {
    return null;
  }
}

// The sources with Wowhead's Forever drop put first (the same mob's Classic
// entry, which has its zone and link, is folded into it)
export async function itemSourcesForever(id: number) {
  const [base, drop] = [itemSources(id), await wowheadDrop(id)];
  if (!drop) return base;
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
  return { ...base, sources: [top, ...base.sources.filter((s) => s !== same)] };
}
