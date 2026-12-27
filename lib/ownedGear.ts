// Gear a character has, worn right now or not (2026-12-25, "once equipped
// once, save it as owned"). Gear lists used to look only at what was worn at
// the last sync, so swapping a piece out put it back on everyone's "still
// needs" lists. Each sync adds what's worn, and gear bound to the character
// in their bags (or bank, when it was open), to a list of item ids that
// rides along in characters.pvp ("owned"), like attunements and currencies.
// Nothing is taken off it: the game doesn't say when a piece is sold.

import type { SupabaseClient } from "@supabase/supabase-js";

const MAX = 1500;

export const cleanOwned = (raw: unknown): number[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((n): n is number => Number.isInteger(n) && n > 0))].slice(-MAX) : [];

// From a character's whole pvp column
export const ownedOf = (pvp: unknown): number[] => cleanOwned((pvp as { owned?: unknown } | null)?.owned);

type Seen = { id?: number; tooltip?: string[] };
const SLOT_LINE = /^(Head|Neck|Shoulders?|Back|Chest|Wrists?|Hands?|Waist|Legs|Feet|Finger|Trinket|One-Hand|Two-Hand|Main Hand|Off Hand|Held In Off-hand|Ranged|Thrown|Relic|Wand|Gun|Bow|Crossbow|Libram|Totem|Idol)\b/i;

// Bound to them and wearable: something in the bags to sell isn't theirs to keep
export const boundGear = (items: Seen[] | undefined): number[] =>
  (items ?? []).flatMap((i) => {
    const top = (i.tooltip ?? []).slice(1, 7);
    return i.id && top.some((l) => /^Soulbound$/i.test(l)) && top.some((l) => SLOT_LINE.test(l)) ? [i.id] : [];
  });

// The list after a sync. Throws when what's on file can't be read, so a
// failed read is never saved over it.
// `held` is what lib/heldGear.ts had saved, read here so it takes no second trip.
export async function ownedAfter(db: SupabaseClient, characterId: string, worn: Seen[], bags: Seen[] | undefined): Promise<{ owned: number[]; held: unknown }> {
  const [had, gear] = await Promise.all([
    db.from("characters").select("owned:pvp->owned, held:pvp->held").eq("id", characterId).single(),
    db.from("equipped_gear").select("item_id").eq("character_id", characterId),
  ]);
  const bad = had.error ?? gear.error;
  if (bad) throw new Error(bad.message);
  const before = (had.data as { owned?: unknown }).owned;
  // The first time, the epics the activity feed saw them put on count too
  const earlier = Array.isArray(before) ? cleanOwned(before) : await epicsWorn(db, characterId);
  const owned = cleanOwned([...earlier, ...(gear.data ?? []).map((g) => g.item_id), ...worn.map((g) => g.id), ...boundGear(bags)]);
  return { owned, held: (had.data as { held?: unknown }).held };
}

async function epicsWorn(db: SupabaseClient, characterId: string): Promise<number[]> {
  const { data, error } = await db.from("activity_events").select("message").eq("character_id", characterId).eq("kind", "epic_gear").limit(1000);
  if (error) throw new Error(error.message);
  const names = [...new Set((data ?? []).flatMap((e) => /^.*? equipped (.+)$/.exec(e.message)?.[1] ?? []))];
  if (!names.length) return [];
  const items = await db.from("items").select("id").in("name", names);
  if (items.error) throw new Error(items.error.message);
  return (items.data ?? []).map((i) => i.id as number);
}
