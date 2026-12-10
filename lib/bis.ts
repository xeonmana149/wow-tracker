import cwf from "./bisLists.json";
import wowhead from "./data/wowhead-bis.json";
import wcl from "./data/wcl-bis.json";
import type { PrebuiltItem, PrebuiltSet } from "./bisSlots";
import { wowheadGuides } from "./wowheadGuides";
export type { PrebuiltItem, PrebuiltSet, PrebuiltSlot } from "./bisSlots";

// Pre-built Pre-BiS sets a character can choose on their Pre-BiS card
// (2026-12-08, "this website is like a pre-built set you can just choose
// if you want and I will have other pre-built sets added eventually too").
//
// To add another source: import its data here, turn each of its lists
// into a PrebuiltSet (slot names as in GEAR_SLOTS, lib/bisSlots.ts) and add
// it to SOURCES with the class it's for.

type CwfItem = { id: number; name: string; icon: string | null; note?: string };
type CwfSlot = CwfItem & { slot: string; color: string | null; alts: CwfItem[] };
type CwfData = { source: string; fetched: string; specs: Record<string, { title: string; url: string; slots: CwfSlot[] }> };

// classicwowforever.com's slot names -> the gear card's
const CWF_SLOTS: Record<string, string> = {
  Shoulder: "Shoulders",
  Wrist: "Wrists",
  "Main hand": "Main Hand",
  "Off hand": "Off Hand",
  Ranged: "Ranged / Relic",
};

const title = (s: string) =>
  s
    .split("-")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

// classicwowforever.com's level-60 lists (scripts/import-bis-lists.mjs)
function cwfSets(): { cls: string; set: PrebuiltSet }[] {
  const data = cwf as CwfData;
  return Object.entries(data.specs).map(([key, spec]) => {
    const cls = title(key.slice(key.lastIndexOf("-") + 1));
    const item = (i: CwfItem, color?: string | null): PrebuiltItem => ({ id: i.id, name: i.name, icon: i.icon, ...(color ? { color } : {}), ...(i.note ? { note: i.note } : {}) });
    return {
      cls,
      set: {
        id: `cwf:${key}`,
        name: title(key.slice(0, key.lastIndexOf("-"))),
        source: "classicwowforever.com",
        url: spec.url,
        guides: wowheadGuides(key),
        slots: spec.slots.map((s) => ({ slot: CWF_SLOTS[s.slot] ?? s.slot, pick: item(s, s.color), alts: s.alts.map((a) => item(a)) })),
      },
    };
  });
}

// Wowhead's Forever BiS guides' gear-planner sets (scripts/import-wowhead-bis.mjs)
type WhData = { source: string; sets: Record<string, { cls: string; name: string; url: string; slots: { slot: string; pick: PrebuiltItem; alts: PrebuiltItem[] }[] }> };
function wowheadSets(): { cls: string; set: PrebuiltSet }[] {
  return Object.entries((wowhead as WhData).sets).map(([key, s]) => ({
    cls: s.cls,
    set: { id: `wh:${key}`, name: s.name, source: "Wowhead", url: s.url, slots: s.slots },
  }));
}

// What the top raiders of each spec wear on Warcraft Logs Forever
// (2026-12-10, "steal their list and create our own bis/pre-bis";
// scripts/import-wcl-bis.mts): the most worn item per slot
type WclData = { source: string; fetched: string; sets: Record<string, { cls: string; spec: string; players: number; slots: { slot: string; pick: PrebuiltItem; alts: PrebuiltItem[] }[] }> };
function wclSets(): { cls: string; set: PrebuiltSet }[] {
  const data = wcl as WclData;
  return Object.entries(data.sets).map(([key, s]) => ({
    cls: s.cls,
    set: {
      id: `wcl:${key}`,
      name: `${s.spec} (top raiders)`,
      source: `Warcraft Logs top ${s.players} raiders, ${data.fetched}`,
      url: "https://forever.warcraftlogs.com",
      slots: s.slots,
    },
  }));
}

const SOURCES = [cwfSets, wowheadSets, wclSets];
let all: { cls: string; set: PrebuiltSet }[] | null = null;

export function prebuiltSetsForClass(cls: string | null | undefined): PrebuiltSet[] {
  if (!cls) return [];
  all ??= SOURCES.flatMap((f) => f());
  return all.filter((s) => s.cls.toLowerCase() === cls.toLowerCase()).map((s) => s.set);
}

// The set to suggest first: the main spec's, else the talent tree with the
// most points
export function suggestedSetId(sets: PrebuiltSet[], mainSpec: string | null | undefined, talentPoints: Record<string, number> = {}): string | null {
  if (!sets.length) return null;
  const byName = (name: string | null | undefined) => (name ? sets.find((s) => s.name.toLowerCase() === name.toLowerCase().trim()) : undefined);
  const top = Object.entries(talentPoints).sort((a, b) => b[1] - a[1])[0];
  return (byName(mainSpec) ?? (top && top[1] > 0 ? byName(top[0]) : undefined) ?? sets[0]).id;
}
