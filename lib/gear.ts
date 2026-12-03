// The game's character window order (2026-12-03): Hands heads the right
// column. Shirt and Tabard aren't in the addon export; the gear card fills
// them from the Forever armory when it can (COSMETIC_SLOTS), and they don't
// count toward the slots-equipped total.
export const COSMETIC_SLOTS = ["Shirt", "Tabard"];
export const LEFT_SLOTS = ["Head", "Neck", "Shoulders", "Back", "Chest", "Shirt", "Tabard", "Wrists"];
export const RIGHT_SLOTS = ["Hands", "Waist", "Legs", "Feet", "Ring 1", "Ring 2", "Trinket 1", "Trinket 2"];
export const BOTTOM_SLOTS = ["Main Hand", "Off Hand", "Ranged / Relic"];

export const TOTAL_SLOTS = [...LEFT_SLOTS, ...RIGHT_SLOTS, ...BOTTOM_SLOTS].filter((s) => !COSMETIC_SLOTS.includes(s)).length;