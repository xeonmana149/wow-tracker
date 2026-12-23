// Server-only. The encyclopedia seen by one character (2026-12-24, from the
// site review): what they can use now, what they're missing and who in the
// group already knows it. Everything is from the characters' last syncs.

import "server-only";
import type { Faction, GearSet, Quest, Recipe } from "./encyclopedia";
import { encyclopedia } from "./encyclopedia";
import { plannerData } from "./goals";
import { crafters, type Crafter } from "./marketView";
import { supabase } from "./supabase";

type Piece = { id: number; name: string };
export type EncPerson = {
  id: string; name: string; user: string | null; owner: string | null; cls: string; level: number; faction: string | null;
  skills: Map<string, number>;
  reps: Map<string, { standing: number; value: number; max: number }>;
  worn: Piece[];
  list: Piece[]; // their own Pre-BiS list
};

type Row = {
  id: string; name: string; user_id: string | null; class: string; level: number; faction: string | null;
  profiles: { display_name?: string } | null;
  character_professions: { profession: string; skill: number }[] | null;
  character_reputations: { name: string; standing: number; value: number; max: number }[] | null;
  equipped_gear: { item_id: number | null; item_name: string | null }[] | null;
  character_prebis: { item_id: number; items: { name: string } | { name: string }[] | null }[] | null;
};

const low = (s: string) => s.toLowerCase();
const KEEP_MS = 5 * 60 * 1000;
let kept: { at: number; data: Promise<EncPerson[]> } | null = null;

async function read(): Promise<EncPerson[]> {
  const { data, error } = await supabase
    .from("characters")
    .select("id, name, user_id, class, level, faction, profiles!user_id(display_name), character_professions(profession, skill), character_reputations(name, standing, value, max), equipped_gear(item_id, item_name), character_prebis(item_id, items(name))")
    .eq("hidden", false)
    .order("level", { ascending: false })
    .order("name");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Row[]).map((c) => ({
    id: c.id, name: c.name, user: c.user_id, owner: c.profiles?.display_name ?? null, cls: c.class, level: c.level, faction: c.faction,
    skills: new Map((c.character_professions ?? []).filter((p) => p.skill > 0).map((p) => [p.profession, p.skill])),
    reps: new Map((c.character_reputations ?? []).map((r) => [low(r.name), r])),
    worn: (c.equipped_gear ?? []).flatMap((g) => (g.item_id ? [{ id: g.item_id, name: g.item_name ?? "" }] : [])),
    list: (c.character_prebis ?? []).map((p) => ({ id: p.item_id, name: (Array.isArray(p.items) ? p.items[0] : p.items)?.name ?? "" })),
  }));
}

// The encyclopedia still works when the characters can't be read
export function encPeople(): Promise<EncPerson[]> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.data;
  const entry = {
    at: Date.now(),
    data: read().catch((e) => {
      console.error("encyclopedia people:", e);
      if (kept === entry) kept = null;
      return [] as EncPerson[];
    }),
  };
  kept = entry;
  return entry.data;
}

// What they're after: their own list, or the site's suggested set
export async function wanted(p: EncPerson): Promise<{ pieces: Piece[]; suggested: boolean }> {
  if (p.list.length) return { pieces: p.list, suggested: false };
  const goals = (await plannerData().catch(() => null))?.people.find((x) => x.id === p.id)?.goals ?? [];
  return { pieces: goals.map((g) => ({ id: g.itemId, name: g.name })), suggested: goals.length > 0 };
}

// Forever remade some Classic pieces under new ids with the same name, and
// the reference data has the old ones
export const hasPiece = (l: Piece[], id: number, name: string) => l.some((x) => x.id === id || (x.name !== "" && low(x.name) === low(name)));

// ---- Recipes
export const RECIPE_FILTERS = [
  ["learn", "Can learn now"], ["missing", "Doesn't know yet"], ["known", "Already knows"], ["friend", "A friend knows, they don't"], ["needed", "Makes something they want"],
] as const;

export type RecipeView = { known: Crafter[]; able: EncPerson[] }; // able: enough skill, hasn't learned it
export async function recipeViews(list: Recipe[]): Promise<Map<string, RecipeView>> {
  const [people, who] = await Promise.all([encPeople(), crafters()]);
  return new Map(
    list.map((r) => {
      const known = who.get(low(`${r.profession}|${r.name}`)) ?? [];
      return [r.id, { known, able: people.filter((p) => r.skill != null && (p.skills.get(r.profession) ?? 0) >= Math.max(1, r.skill) && !known.some((k) => k.character === p.name)) }];
    })
  );
}

const gone = (r: Recipe) => !!r.plan && !!encyclopedia().items.get(Number(r.plan.id))?.unavailable;

export function recipeFits(r: Recipe, v: RecipeView, p: EncPerson, show: string, want: Piece[]): boolean {
  const knows = v.known.some((k) => k.character === p.name);
  if (show === "known") return knows;
  if (show === "learn") return v.able.some((x) => x.id === p.id) && !gone(r);
  if (show === "missing") return p.skills.has(r.profession) && !knows;
  if (show === "friend") return !knows && v.known.some((k) => k.user !== p.user);
  if (show === "needed") return !!r.makes && hasPiece(want, Number(r.makes.id), r.makes.name) && !hasPiece(p.worn, Number(r.makes.id), r.makes.name);
  return true;
}

// ---- Gear sets
export const SET_FILTERS = [["wearing", "Wearing some of it"], ["needed", "Has pieces they want"]] as const;
export function setView(s: GearSet, p: EncPerson, want: Piece[]) {
  const worn = s.pieces.filter((x) => hasPiece(p.worn, Number(x.item.id), x.item.name));
  return { worn, want: s.pieces.filter((x) => !worn.includes(x) && hasPiece(want, Number(x.item.id), x.item.name)) };
}

// The bonuses of the Forever version of a set, when that's what they wear or want
export async function foreverBonuses(s: GearSet, pieces: Piece[]): Promise<{ via: Piece; lines: string[] } | null> {
  const names = new Set(s.pieces.map((x) => low(x.item.name)));
  const ids = new Set(s.pieces.map((x) => Number(x.item.id)));
  const via = pieces.find((x) => !ids.has(x.id) && names.has(low(x.name)));
  if (!via) return null;
  const { data } = await supabase.from("items").select("item_set_bonuses").eq("id", via.id).maybeSingle();
  const lines = ((data?.item_set_bonuses ?? []) as unknown[]).filter((x): x is string => typeof x === "string");
  return lines.length ? { via, lines } : null;
}

// ---- Reputations
export const STANDINGS = ["Hated", "Hostile", "Unfriendly", "Neutral", "Friendly", "Honored", "Revered", "Exalted"]; // standing 1-8
export const standingNo = (s: string | null) => (s ? STANDINGS.indexOf(s) + 1 : 0);
export const REP_FILTERS = [["buy", "Has rewards they can buy"], ["locked", "Has rewards still to unlock"], ["friend", "A friend is further along"]] as const;
export function repView(f: Faction, p: EncPerson, people: EncPerson[]) {
  const mine = p.reps.get(low(f.name)) ?? null;
  const at = mine?.standing ?? 0;
  const need = f.rewards.map((r) => standingNo(r.standing));
  const open = need.filter((n) => n > 0 && n <= at).length;
  const ahead = people
    .flatMap((x) => { const r = x.reps.get(low(f.name)); return x.user !== p.user && r && (r.standing > at || (r.standing === at && r.value > (mine?.value ?? 0))) ? [{ who: x.name, standing: r.standing, value: r.value }] : []; })
    .sort((a, b) => b.standing - a.standing || b.value - a.value);
  const next = Math.min(...need.filter((n) => n > at), 99);
  return { mine, open, locked: need.filter((n) => n > at).length, next: next < 99 ? { standing: STANDINGS[next - 1], rewards: need.filter((n) => n === next).length } : null, ahead: ahead[0] ?? null };
}

// ---- Quests
// Old enough, on the right side and the right class. Finished quests aren't
// synced, so it can't leave those out.
export function canPickUp(q: Quest, p: EncPerson): boolean {
  const need = q.required ?? q.level ?? 0;
  const side = q.side?.toLowerCase();
  if (need > p.level) return false;
  if (p.faction && (side === "horde" || side === "alliance") && side !== p.faction.toLowerCase()) return false;
  return !q.classes.length || q.classes.some((c) => low(c) === low(p.cls));
}
