import type { ListKind } from "./bisSlots";
import { listsOf } from "./trackedLists";
import "server-only";
// A character's enchants against the best ones for the spec, priced (2026-12-24)

import { advise, beats, enchantId, ENCHANTS_FETCHED, ENCHANT_SLOTS, kindOf, popular, specKey, specName, specsOf, statusOf, type Enchant } from "./enchants";
import type { EnchantOption, EnchantRow, EnchantView } from "./enchantTypes";
import { marketFor } from "./goals";
import { costToBuy, crafterKey, crafters, itemBasics, recipeNamed, recipesMaking, type Market } from "./marketView";
import { RACE_FACTION } from "./options";
import { supabase } from "./supabase";

type Who = Awaited<ReturnType<typeof crafters>>;
export type EnchantGear = { slot: string; item_id: number | null; item_name: string | null; item_link: string | null; tooltip: unknown };

export function option(e: Enchant, uses: number, m: Market | null, who: Who): EnchantOption {
  const recipe = e.item ? (recipesMaking(e.item)[0] ?? null) : recipeNamed("Enchanting", e.name);
  let cost: number | null = null;
  let short: string[] = [];
  const mats = m && recipe ? recipe.reagents.map(([id, n]) => { const b = itemBasics(m, id); return { id, name: b.name, icon: b.icon, color: b.color, n }; }) : [];
  if (m && e.item) {
    const c = costToBuy(m, e.item, 1);
    if (c.got) cost = c.cost;
  }
  if (m && recipe && cost === null) {
    const parts = recipe.reagents.map(([id, n]) => ({ id, n, c: costToBuy(m, id, n) }));
    short = parts.filter((p) => p.c.got < p.n).map((p) => itemBasics(m, p.id).name);
    if (!short.length) cost = parts.reduce((t, p) => t + p.c.cost, 0);
  }
  return {
    id: e.id, name: e.name.replace(/^Enchant [\w\s-]+? - /, ""), label: e.label, text: e.text, uses, cost, short, mats,
    url: `https://www.wowhead.com/forever/${e.item ? `item=${e.item}` : `spell=${e.spell}`}`,
    by: !e.item ? "enchanter" : e.prof ? "item" : "reward",
    from: e.from, recipe: recipe?.id ?? null, item: e.item,
    makers: recipe ? [...new Set((who.get(crafterKey(recipe)) ?? []).map((c) => c.character))] : [],
  };
}

export function enchantRows(key: string, gear: EnchantGear[], list: Map<string, { id: number; name: string }>, m: Market | null, who: Who): EnchantRow[] {
  return ENCHANT_SLOTS.flatMap((slot): EnchantRow[] => {
    const g = gear.find((x) => x.slot === slot);
    if (!g) return [];
    const kind = kindOf(slot, g.tooltip);
    const a = advise(key, slot, kind);
    if (!a) return [];
    const { status, now } = statusOf(a, slot, kind, enchantId(g.item_link));
    const as = (e: Enchant) => option(e, a.uses.get(e) ?? 0, m, who);
    const best = as(a.best);
    // Others that plenty of them use, then cheaper ones
    const rest = a.others.map((e) => ({ o: { ...as(e), stronger: beats(e, a.best) }, liked: popular(a, e) || beats(e, a.best) }));
    const cheap = rest.filter((x) => !x.liked && x.o.cost !== null && (best.cost === null || x.o.cost < best.cost * 0.8)).slice(0, 2);
    const want = list.get(slot);
    return [{
      slot, item: { id: g.item_id, name: g.item_name ?? slot }, replacing: want && want.id !== g.item_id ? want.name : null,
      now: status === "missing" ? null : { label: now?.label ?? "An enchant the site doesn't know", uses: now ? (a.uses.get(now) ?? 0) : 0 },
      status, optional: a.optional, sample: a.sample, pooled: a.pooled, best, others: [...rest.filter((x) => x.liked), ...cheap].map((x) => x.o).slice(0, 3),
    }];
  });
}

export async function enchantView(id: string, spec: string | null, kind: ListKind = "prebis"): Promise<EnchantView | null> {
  const [{ data: c }, gear, list, who] = await Promise.all([
    supabase.from("characters").select("class, race, level, faction, main_spec, main_role").eq("id", id).maybeSingle(),
    supabase.from("equipped_gear").select("slot, item_id, item_name, item_link, tooltip").eq("character_id", id),
    listsOf([id], kind),
    crafters(),
  ]);
  if (!c) return null;
  if (gear.error) throw new Error(gear.error.message);
  const specs = specsOf(c.class);
  const key = specs.find((k) => specName(k) === spec) ?? specKey(c.class, c.main_spec, c.main_role) ?? specs[0];
  if (!key) return null;
  const m = await marketFor(c.faction ?? RACE_FACTION[c.race] ?? null);
  const wants = new Map((list.get(id)?.items ?? []).filter((i) => i.slot).map((i) => [i.slot, { id: i.id, name: i.name }]));
  // The best enchants need level 60 materials and items
  const rows = c.level >= 60 ? enchantRows(key, (gear.data ?? []) as EnchantGear[], wants, m, who) : [];
  // Each item on the list with its own best enchant (a two-hander's isn't a
  // sword's). One they have on already keeps the enchant it has.
  const { data: tips } = rows.length && wants.size ? await supabase.from("items").select("id, tooltip").in("id", [...wants.values()].map((w) => w.id)) : { data: null };
  const tip = new Map((tips ?? []).map((t) => [t.id as number, t.tooltip as unknown]));
  const planned = [...wants].flatMap(([slot, w]) => (tip.has(w.id) ? [{ slot, item_id: w.id, item_name: w.name, item_link: null, tooltip: tip.get(w.id) }] : []));
  const wanted = rows.length ? enchantRows(key, planned, wants, m, who).map((r) => {
    const on = rows.find((x) => x.slot === r.slot && x.item.id === r.item.id) ?? rows.find((x) => x.item.id === r.item.id);
    return on ? { ...on, slot: r.slot } : r;
  }) : [];
  return { spec: specName(key), specs: specs.map(specName), fetched: ENCHANTS_FETCHED, priced: !!m, rows, wanted };
}
