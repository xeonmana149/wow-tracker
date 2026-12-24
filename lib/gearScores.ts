// Server-only. Everyone's GearScore, from the gear the tracker addon synced.
// Item levels are the game's own where its tooltip had one, then Wowhead's
// Forever page, then the items table. A character with an item none of them
// know gets no score: a partial one would look like worse gear.

import "server-only";
import { foreverLevels } from "./foreverGear";
import { gearScore, scored, type GearScore, type ScoredItem } from "./gearScore";
import { supabase } from "./supabase";

type Worn = { slot: string; item_id: number | null; item_quality: string | null; tooltip: unknown };
const QUALITY: Record<string, number> = { "9d9d9d": 0, ffffff: 1, "1eff00": 2, "0070dd": 3, a335ee: 4, ff8000: 5 };
const lines = (t: unknown) => (Array.isArray(t) ? t.map(String) : []);
const gameLevel = (w: Worn) => Number(lines(w.tooltip).map((l) => l.match(/^Item Level (\d+)/)?.[1]).find(Boolean)) || null;

export async function gearScores<T extends Worn>(people: { id: string; class: string; gear: T[] }[]): Promise<Record<string, GearScore>> {
  const worn = people.map((p) => ({ ...p, gear: p.gear.filter((g) => scored(g.slot)) }));
  const ask = [...new Set(worn.flatMap((p) => p.gear.flatMap((g) => (g.item_id && !gameLevel(g) ? [g.item_id] : []))))];
  const levels = await foreverLevels(ask);
  const left = ask.filter((id) => !levels.has(id));
  if (left.length) {
    const { data } = await supabase.from("items").select("id, level").in("id", left);
    for (const i of data ?? []) if (i.level) levels.set(i.id, i.level);
  }
  const out: Record<string, GearScore> = {};
  for (const p of worn) {
    const items = p.gear.map((g): ScoredItem | null => {
      const level = gameLevel(g) ?? levels.get(g.item_id ?? 0);
      const quality = QUALITY[(g.item_quality ?? "").replace("#", "").toLowerCase()];
      return level && quality !== undefined ? { slot: g.slot, quality, level, twoHand: lines(g.tooltip).some((l) => /^Two-Hand\b/.test(l)) } : null;
    });
    const whole = items.filter((i) => i !== null);
    const score = whole.length === items.length ? gearScore(whole, p.class) : null;
    if (score) out[p.id] = score;
  }
  return out;
}

export async function gearScoresFor(people: { id: string; class: string }[]): Promise<Record<string, GearScore>> {
  if (!people.length) return {};
  const { data, error } = await supabase.from("equipped_gear").select("character_id, slot, item_id, item_quality, tooltip").in("character_id", people.map((p) => p.id));
  if (error) throw new Error(error.message);
  return gearScores(people.map((p) => ({ ...p, gear: (data ?? []).filter((g) => g.character_id === p.id) })));
}
