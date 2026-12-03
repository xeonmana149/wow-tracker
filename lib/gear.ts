// The game's character window order (2026-12-03): Hands heads the right
// column. The game also has Shirt and Tabard between Chest and Wrists; the
// addon doesn't export those, so the gear card leaves gaps there (GAP).
export const GAP = "";
export const LEFT_SLOTS = ["Head", "Neck", "Shoulders", "Back", "Chest", GAP, GAP, "Wrists"];
export const RIGHT_SLOTS = ["Hands", "Waist", "Legs", "Feet", "Ring 1", "Ring 2", "Trinket 1", "Trinket 2"];
export const BOTTOM_SLOTS = ["Main Hand", "Off Hand", "Ranged / Relic"];

export const TOTAL_SLOTS = [...LEFT_SLOTS, ...RIGHT_SLOTS, ...BOTTOM_SLOTS].filter((s) => s !== GAP).length;