// Types and slot names for the pre-BiS lists (lib/bis.ts), kept apart from
// the list data so client components can use them without bundling it.

export type BisItem = { id: number; name: string; icon: string | null; note?: string };
export type BisSlot = BisItem & { slot: string; color: string | null; alts: BisItem[] };
export type BisSpec = { key: string; spec: string; title: string; url: string; slots: BisSlot[] };

// The list's slot names -> the gear card's (equipped_gear.slot)
export const BIS_GEAR_SLOTS: Record<string, string[]> = {
  Shoulder: ["Shoulders"],
  Wrist: ["Wrists"],
  "Ring 1": ["Ring 1", "Ring 2"],
  "Ring 2": ["Ring 1", "Ring 2"],
  "Trinket 1": ["Trinket 1", "Trinket 2"],
  "Trinket 2": ["Trinket 1", "Trinket 2"],
  "Main hand": ["Main Hand"],
  "Off hand": ["Off Hand"],
  Ranged: ["Ranged / Relic"],
};
export const gearSlotsFor = (bisSlot: string) => BIS_GEAR_SLOTS[bisSlot] ?? [bisSlot];

