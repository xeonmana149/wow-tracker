// Server-only. Prices a profession plan for one character (lib/skillPlan.ts
// has the rules): what to make, what it costs and what it opens up.

import type { ListKind } from "./bisSlots";
import { listsOf } from "./trackedLists";
import rangeData from "./data/skill-ranges.json";
import { AH_CUT, costToBuy, itemBasics, PROFESSIONS, rowFor, searchRecipes, type Market, type Recipe } from "./marketView";
import { plan, type Known, type Option, type Range, type Step } from "./skillPlan";
import { supabase } from "./supabase";

const RANGES = rangeData as unknown as Record<string, Range>;
export const MAX_SKILL = 300;
export const CRAFTS = ["Alchemy", "Blacksmithing", "Enchanting", "Engineering", "Leatherworking", "Tailoring", "Cooking", "First Aid"];
const RANKS = [75, 150, 225];
const MAX_BOUGHT = 8;
const WORTH = 1000; // copper a recipe has to save before it's worth the bother

export type PlanPerson = { id: string; name: string; cls: string; faction: string | null; profs: { name: string; skill: number }[] };
type Priced = Option & { recipe: Recipe };
export type PlanStep = {
  recipe: { id: number; name: string };
  item: ReturnType<typeof itemBasics> | null;
  how: Known;
  buy: { item: ReturnType<typeof itemBasics>; price: number } | null; // the recipe, when it has to be bought
  from: number;
  to: number;
  crafts: number;
  needs: { item: ReturnType<typeof itemBasics>; qty: number }[];
};
export type ProfessionPlan = {
  steps: PlanStep[];
  stuck: number | null;
  materials: number; // copper, for the whole plan
  short: string[]; // materials there aren't enough of for sale
  vendorBack: number; // selling what's made to a vendor
  rawValue: number; // what the auction house materials sell for as they are
  resale: { item: ReturnType<typeof itemBasics>; made: number; each: number; perDay: number }[]; // things made that do sell
  recipes: number; // recipes to buy, on top of the materials
  alone: { reach: number; cost: number }; // without buying any: how far, and the cost after vendoring
  ranks: number[];
  unpriced: number; // usable recipes left out for want of a price
  goals: { name: string; id: number; needs: number; known: boolean; from: number }[]; // Pre-BiS items this profession makes
};

type Row = {
  id: string; name: string; class: string; faction: string | null; level: number;
  character_professions: { profession: string; skill: number }[] | null;
};
export async function planPeople(): Promise<PlanPerson[]> {
  const { data, error } = await supabase.from("characters").select("id, name, class, faction, level, character_professions(profession, skill)").eq("hidden", false).order("level", { ascending: false }).order("name");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Row[])
    .map((c) => ({
      id: c.id, name: c.name, cls: c.class, faction: c.faction,
      profs: (c.character_professions ?? []).filter((p) => p.skill > 0).map((p) => ({ name: p.profession, skill: p.skill })).sort((a, b) => b.skill - a.skill || a.name.localeCompare(b.name)),
    }))
    .filter((c) => c.profs.length > 0);
}

const rangeOf = (r: Recipe) => RANGES[`${r.prof}|${r.name}`.toLowerCase()];
// Transmutes have a long cooldown, so they can't be made over and over
const usable = (r: Recipe) => r.reagents.length > 0 && !/Transmut|SEASON OF DISCOVERY/i.test(r.category);

function totals(m: Market, steps: Step<Priced>[]) {
  const need = new Map<number, number>();
  for (const s of steps) for (const [id, q] of s.option.recipe.reagents) need.set(id, (need.get(id) ?? 0) + q * s.crafts);
  let materials = 0;
  let rawValue = 0;
  const short: string[] = [];
  for (const [id, q] of need) {
    const b = costToBuy(m, id, q);
    materials += b.cost;
    if (b.got < q) short.push(`${itemBasics(m, id).name} (${(q - b.got).toLocaleString("en-US")} more)`);
    if (b.from === "ah") rawValue += b.cost * (1 - AH_CUT);
  }
  return { materials: Math.round(materials), rawValue: Math.round(rawValue), short };
}

const madeOf = (r: Recipe, crafts: number) => crafts * Math.max(1, (r.qty[0] + r.qty[1]) / 2);
const vendorOf = (m: Market, r: Recipe) => {
  const b = r.item ? itemBasics(m, r.item) : null;
  return b?.vendorSure ? b.vendor * madeOf(r, 1) : 0;
};

export async function professionPlan(m: Market, who: PlanPerson, prof: string, from: number, to: number, kind: ListKind = "prebis"): Promise<ProfessionPlan> {
  const [knownRow, wanted] = await Promise.all([
    supabase.from("character_professions").select("recipes").eq("character_id", who.id).eq("profession", prof).limit(1),
    listsOf([who.id], kind),
  ]);
  if (knownRow.error) throw new Error(knownRow.error.message);
  const known = new Set(((knownRow.data?.[0]?.recipes ?? []) as (string | { name?: string })[]).map((r) => (typeof r === "string" ? r : (r?.name ?? "")).toLowerCase()));

  const own: Priced[] = [];
  const buyable: Priced[] = [];
  let unpriced = 0;
  const all = searchRecipes("", Infinity).filter((r) => r.prof === prof);
  for (const r of all) {
    const range = rangeOf(r);
    if (!range || !usable(r) || range[0] >= to || range[3] <= from) continue;
    const how: Known | null = known.has(r.name.toLowerCase()) ? "known" : range[4] === 1 ? "trainer" : range[4] === 2 ? "plan" : null;
    if (!how) continue;
    // Priced ten at a time, so one cheap listing doesn't decide it
    let cost = 0;
    let missing = false;
    for (const [id, q] of r.reagents) {
      const b = costToBuy(m, id, q * 10);
      if (b.got < q * 10) missing = true;
      cost += b.cost / 10;
    }
    if (missing) {
      if (how !== "plan") unpriced++;
      continue;
    }
    (how === "plan" ? buyable : own).push({ id: r.id, name: r.name, range, how, perCraft: cost - vendorOf(m, r), recipe: r });
  }

  const net = (steps: Step<Priced>[]) => totals(m, steps).materials - steps.reduce((n, s) => n + vendorOf(m, s.option.recipe) * s.crafts, 0);
  const reach = (p: { stuck: number | null }) => p.stuck ?? to;
  // Buys the recipe that helps most, then looks again, until none is worth it
  let base = plan(own, from, to);
  let cost = net(base.steps);
  const alone = { reach: reach(base), cost: Math.round(cost) };
  const have = [...own];
  const bought = new Map<Priced, number>();
  const shop = buyable.map((o) => ({ o, price: costToBuy(m, o.range[5], 1) })).filter((x) => x.price.got > 0).map((x) => ({ o: x.o, price: x.price.cost }));
  while (bought.size < MAX_BOUGHT) {
    let pick: { o: Priced; price: number; p: typeof base; cost: number } | null = null;
    for (const { o, price } of shop) {
      if (bought.has(o)) continue;
      const p = plan([...have, o], from, to);
      if (!p.steps.some((s) => s.option === o)) continue;
      const c = net(p.steps) + price;
      const over = pick ?? { p: base, cost: cost - WORTH };
      if (reach(p) > reach(over.p) || (reach(p) === reach(over.p) && c < over.cost)) pick = { o, price, p, cost: c };
    }
    if (!pick) break;
    have.push(pick.o);
    bought.set(pick.o, pick.price);
    base = pick.p;
    cost = pick.cost - pick.price; // what's spent on recipes is counted apart
  }
  // One bought early may have been replaced by a later one
  for (const o of [...bought.keys()]) if (!base.steps.some((s) => s.option === o)) bought.delete(o);
  const recipes = [...bought.values()].reduce((n, c) => n + c, 0);

  const resale = new Map<number, ProfessionPlan["resale"][number]>();
  for (const s of base.steps) {
    const r = s.option.recipe;
    if (!r.item) continue;
    const row = rowFor(m, r.item);
    if (!row.avgSold || row.speed === null || row.speed === "rarely") continue;
    const each = Math.floor(Math.min(row.avgSold, row.mkt || row.avgSold) * (1 - AH_CUT));
    if (row.vendorSure && each <= row.vendor) continue;
    const made = madeOf(r, s.crafts) + (resale.get(r.item)?.made ?? 0);
    resale.set(r.item, { item: itemBasics(m, r.item), made, each, perDay: row.perDay });
  }

  const wants = new Set((wanted.get(who.id)?.items ?? []).map((w) => w.id));
  const goals = all
    .filter((r) => r.item && wants.has(r.item))
    .map((r) => ({ name: r.name, id: r.item!, needs: rangeOf(r)?.[0] ?? 0, known: known.has(r.name.toLowerCase()), from: rangeOf(r)?.[4] ?? 0 }));

  return {
    steps: base.steps.map((s) => ({
      recipe: { id: s.option.id, name: s.option.name },
      item: s.option.recipe.item ? itemBasics(m, s.option.recipe.item) : null,
      how: s.option.how,
      buy: bought.has(s.option) ? { item: itemBasics(m, s.option.range[5]), price: bought.get(s.option)! } : null,
      from: s.from, to: s.to, crafts: s.crafts,
      needs: s.option.recipe.reagents.map(([id, q]) => ({ item: itemBasics(m, id), qty: q * s.crafts })),
    })),
    stuck: base.stuck,
    ...totals(m, base.steps),
    vendorBack: Math.round(base.steps.reduce((n, s) => n + vendorOf(m, s.option.recipe) * s.crafts, 0)),
    resale: [...resale.values()].sort((a, b) => b.each * b.made - a.each * a.made).slice(0, 5),
    recipes,
    alone,
    ranks: RANKS.filter((r) => from <= r && to > r),
    unpriced,
    goals,
  };
}

export const isCraft = (p: string) => CRAFTS.includes(p) && PROFESSIONS.includes(p);
