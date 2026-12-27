// Server-only by its data. The wearable gear a character has on them, kept
// with each sync (2026-12-27, gear sets): a fishing pole in the bags isn't
// worn or soulbound, so lib/ownedGear.ts never knew about it. Rides along in
// characters.pvp ("held"). An item keeps the last time it was seen and the
// enchant it had then, so a piece that's swapped out isn't forgotten, and one
// that's gone from the bags isn't called "in your bags".

import { ENCHANTS, enchantId, fits, kindOf } from "./enchants";
import { SLOT_INVENTORY } from "./bisSlots";

const MAX = 500;
export type HeldRow = [id: number, ench: number, bound: 0 | 1, seen: number]; // ench 0: none, -1: one the site doesn't know
export type Held = { t: number; list: HeldRow[] }; // t: the last sync that listed the bags

export function cleanHeld(raw: unknown): Held | null {
  const r = raw as Held | null;
  if (!r || typeof r !== "object" || !(r.t > 0) || !Array.isArray(r.list)) return null;
  const n = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0;
  return { t: r.t, list: r.list.filter((x): x is HeldRow => Array.isArray(x) && x.length === 4 && x.every((v, i) => n(v) || (i === 1 && v === -1)) && x[0] > 0).slice(0, MAX) };
}

const SLOT_WORDS: [RegExp, string][] = [
  [/^Head\b/i, "Head"], [/^Neck\b/i, "Neck"], [/^Shoulders?\b/i, "Shoulders"], [/^Back\b/i, "Back"], [/^Chest\b/i, "Chest"], [/^Wrists?\b/i, "Wrists"], [/^Hands?\b/i, "Hands"],
  [/^Waist\b/i, "Waist"], [/^Legs\b/i, "Legs"], [/^Feet\b/i, "Feet"], [/^Finger\b/i, "Ring 1"], [/^Trinket\b/i, "Trinket 1"],
  [/^(One-Hand|Two-Hand|Main Hand)\b/i, "Main Hand"], [/^(Off Hand|Held In Off-?hand)\b/i, "Off Hand"], [/^(Ranged|Thrown|Relic)\b/i, "Ranged / Relic"],
];
// The slot an item goes in, from its tooltip; null for what can't be worn
export function slotFromTooltip(tip: string[]): string | null {
  // "Pattern: ..." shows the item it makes underneath
  if (/^(Recipe|Pattern|Plans|Schematic|Formula|Manual|Design):/i.test(tip[0] ?? "")) return null;
  for (const l of tip.slice(1, 9)) {
    const hit = SLOT_WORDS.find(([re]) => re.test(l.trim()));
    if (hit) return hit[1] in SLOT_INVENTORY ? hit[1] : null;
  }
  return null;
}

// "Enchanted: Stamina +1 and Armor +8" is the site's "+1 Stamina, +8 Armor"
const parts = (s: string) => s.split(/,| and /i).map((p) => p.toLowerCase().match(/[a-z]+|\d+/g)?.sort().join(" ") ?? "").sort().join("|");
export function enchantInTooltip(tip: string[], slot: string): number {
  const line = tip.find((l) => /^Enchanted:/i.test(l))?.replace(/^Enchanted:\s*/i, "");
  if (!line) return 0;
  const same = ENCHANTS.filter((e) => parts(e.label) === parts(line));
  const kind = kindOf(slot, tip);
  return (same.find((e) => fits(e, slot, kind)) ?? same[0])?.id ?? -1;
}

type Seen = { id?: number; link?: string; tooltip?: string[] };
export function heldAfter(before: unknown, worn: Record<string, Seen>, bags: Seen[] | undefined, now: number): Held | undefined {
  const had = cleanHeld(before);
  if (!bags) return had ?? undefined;
  const rows = new Map<number, HeldRow>((had?.list ?? []).map((r) => [r[0], r]));
  const put = (r: HeldRow) => { rows.delete(r[0]); rows.set(r[0], r); };
  for (const i of bags) {
    const tip = i.tooltip ?? [];
    const slot = i.id ? slotFromTooltip(tip) : null;
    if (i.id && slot) put([i.id, enchantInTooltip(tip, slot), tip.slice(1, 7).some((l) => /^Soulbound$/i.test(l)) ? 1 : 0, now]);
  }
  for (const g of Object.values(worn)) if (g.id) put([g.id, enchantId(g.link), 1, now]);
  return { t: now, list: [...rows.values()].slice(-MAX) };
}
