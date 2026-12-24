import type { Price } from "./currencies";
// Types and slot names for Pre-BiS lists and pre-built sets (lib/bis.ts),
// kept apart from the set data so client components can use them without
// bundling it.

export type PrebuiltItem = { id: number; name: string; icon: string | null; color?: string | null; note?: string };
// One slot of a pre-built set: the pick, then the next best in order
export type PrebuiltSlot = { slot: string; pick: PrebuiltItem; alts: PrebuiltItem[] };
export type PrebuiltSet = {
  id: string; // unique across sources, e.g. "cwf:enhancement-shaman"
  name: string; // "Enhancement"
  source: string; // "classicwowforever.com"
  url: string | null;
  slots: PrebuiltSlot[];
  // Other guides for the same spec (Wowhead's BiS guide)
  guides?: { label: string; url: string }[];
  updated?: string; // when the guide was last changed
  note?: string; // how the list was made, when it isn't the guide's own
};

export type ListKind = "prebis" | "bis";
export const LIST_NAME: Record<ListKind, string> = { prebis: "Pre-BiS", bis: "BiS" };

// The gear card's slots (equipped_gear.slot and character_prebis.slot), in
// the order the Pre-BiS card lists them
export const GEAR_SLOTS = [
  "Head",
  "Neck",
  "Shoulders",
  "Back",
  "Chest",
  "Wrists",
  "Hands",
  "Waist",
  "Legs",
  "Feet",
  "Ring 1",
  "Ring 2",
  "Trinket 1",
  "Trinket 2",
  "Main Hand",
  "Off Hand",
  "Ranged / Relic",
] as const;

// Rings and trinkets can be worn in either of their two slots
export function sameKindSlots(slot: string): string[] {
  if (slot.startsWith("Ring")) return ["Ring 1", "Ring 2"];
  if (slot.startsWith("Trinket")) return ["Trinket 1", "Trinket 2"];
  return [slot];
}

// items.inventory_type values that fit each slot (for the item search)
export const SLOT_INVENTORY: Record<string, string[]> = {
  Head: ["HEAD"],
  Neck: ["NECK"],
  Shoulders: ["SHOULDER"],
  Back: ["CLOAK"],
  Chest: ["CHEST", "ROBE"],
  Wrists: ["WRIST"],
  Hands: ["HAND"],
  Waist: ["WAIST"],
  Legs: ["LEGS"],
  Feet: ["FEET"],
  "Ring 1": ["FINGER"],
  "Ring 2": ["FINGER"],
  "Trinket 1": ["TRINKET"],
  "Trinket 2": ["TRINKET"],
  "Main Hand": ["WEAPON", "TWOHWEAPON", "WEAPONMAINHAND"],
  "Off Hand": ["WEAPON", "WEAPONOFFHAND", "SHIELD", "HOLDABLE"],
  "Ranged / Relic": ["RANGED", "RANGEDRIGHT", "THROWN", "RELIC"],
};

// What /api/items/prebis-info says about an item (where it comes from, its
// item level, its auction house price)
export type PrebisSource = {
  kind: "drop" | "quest" | "vendor" | "object" | "crafted" | "container";
  id: number;
  name: string;
  zone: string;
  chance: number | null;
  url: string | null;
  faction: "Alliance" | "Horde" | null;
  // The drop chance is Wowhead's for Forever (else Classic's loot tables)
  forever?: boolean;
  // Classic has it, but Forever hasn't opened that raid or event yet
  later?: true;
  // What a vendor asks: copper, currencies, or both
  copper?: number;
  tokens?: Price[];
};
export type PrebisInfo = {
  quality: string | null; // "#a335ee", from the items table
  ilvl: number | null;
  req: number | null;
  binding: string | null;
  sources: PrebisSource[];
  more: number;
  place: string | null;
  ah: { price: number; listed: number; sold: number } | null;
};
