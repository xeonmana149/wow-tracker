import "server-only";
// What to get next, slot by slot (2026-12-24, "shouldn't it be like per slot,
// and go by pre-bis/bis lists first"). Each slot has one target, from the
// character's own list or else a guide's. Anything else that fits the slot is
// an alternative kept under it, and never takes its place.

import { prebuiltSetsForClass, suggestedSetId } from "./bis";
import { GEAR_SLOTS, sameKindSlots } from "./bisSlots";
import { held, toPurse, type Purse } from "./currencies";
import { deriveStats, type TalentRow } from "./derivedStats";
import { enchantRows, type EnchantGear } from "./enchantPlan";
import { advise, enchantAsItem, enchantId, kindOf, roleOf, specKey, specName, statusOf, ENCHANTS, type Enchant } from "./enchants";
import { foreverGear } from "./foreverGear";
import { compare, swapped, totalsOf, type Worn } from "./gearCompare";
import { gearItem, type GearItem } from "./gearItem";
import type { GoalAction, PlannerData } from "./goalTypes";
import { goalActions, marketFor, plannerData } from "./goals";
import { baseMiss, bossLevel, hitPenalty } from "./hitRules";
import { crafters } from "./marketView";
import { RACE_FACTION } from "./options";
import { supabase } from "./supabase";
import { effortOf, meleeIndex, repLeft, worth, type Alt, type EnchantPick, type ListKind, type Pick, type Rep, type Sheet, type SlotRow, type Source, type UpgradeView, type Way } from "./upgradeMath";

type GearDb = EnchantGear & { item_quality: string | null; item_icon: string | null };
type Entry = { slot: string; id: number };
const TINY = 0.05; // % under this is no gain worth listing
const hasteOf = (e: Enchant) => e.stats.PCT_ITEM_MOD_HASTE_RATING_SHORT ?? 0;
const SHOWN = ["Strength", "Agility", "Stamina", "Intellect", "hit", "crit", "ap", "expertise", "Spell Damage", "Healing"];
const isSlot = (s: string) => (GEAR_SLOTS as readonly string[]).includes(s);
// Battleground factions come in pairs; an item lists both, and one is yours
const SIDE: Record<string, string> = { "Stormpike Guard": "Alliance", "Silverwing Sentinels": "Alliance", "The League of Arathor": "Alliance", "Frostwolf Clan": "Horde", "Warsong Outriders": "Horde", "The Defilers": "Horde" };

type RepRow = { name: string; standing_label: string; value: number; max: number };
function repFor(item: GearItem, faction: string | null, reps: RepRow[]): Rep | null {
  const r = item.rep.find((x) => !SIDE[x.faction] || !faction || SIDE[x.faction] === faction);
  if (!r) return null;
  const have = reps.find((x) => x.name.toLowerCase() === r.faction.toLowerCase());
  return { faction: r.faction, standing: r.standing, now: have?.standing_label ?? null, left: repLeft(r.standing, have?.standing_label ?? null, have?.value ?? 0, have?.max ?? 0), known: !!have };
}

// Every way to get an item, easiest for this character first
function waysFor(x: GoalAction | undefined, rep: Rep | null, gold: number, purse: Purse | null, me: string, data: PlannerData): Pick_<"ways" | "effort" | "order" | "cost" | "sources"> {
  const ways: Way[] = [];
  const sources = new Set<Source>();
  if (x?.buy) {
    sources.add("Auction house");
    ways.push({ how: "gold", copper: x.buy, via: "auction", who: null, recipe: null });
  }
  if (x?.craft) {
    const { cost, crafters: who, recipeId, prof, short } = x.craft;
    sources.add("Crafting");
    ways.push(cost && who.length ? { how: "gold", copper: cost, via: "craft", who: who[0].character, recipe: recipeId } : { how: "make", prof, who: who[0]?.character ?? null, short: short.map((s) => s.name) });
  }
  if (x?.vendor) {
    sources.add("Vendor");
    const { tokens, copper, name } = x.vendor;
    if (tokens) ways.push({ how: "tokens", price: tokens, held: tokens.map((p) => held(purse, p.name)), copper, from: name });
    else if (copper) ways.push({ how: "gold", copper, via: "vendor", who: name, recipe: null });
  }
  if (x?.at) {
    const { place, guide, raid, boss, quest, chance, forever, kills } = x.at;
    sources.add(raid ? "Raid" : "Dungeon");
    if (quest) sources.add("Quest");
    const friends = data.people.filter((p) => p.id !== me && p.goals.some((g) => g.at?.place === place)).map((p) => p.name);
    ways.push({ how: "run", place, guide, raid, boss, quest, chance, forever, kills, median: data.places.find((p) => p.place === place)?.median ?? null, friends });
  }
  if (rep) {
    sources.add("Reputation");
    if (!ways.length) ways.push({ how: "rep" });
  }
  if (!ways.length) ways.push({ how: "unknown" });
  const rated = ways.map((w) => ({ w, e: effortOf(w, gold, rep) })).sort((a, b) => (a.e?.[0] ?? 9) - (b.e?.[0] ?? 9) || (a.e?.[1] ?? 0) - (b.e?.[1] ?? 0));
  const prices = ways.flatMap((w) => (w.how === "gold" ? [w.copper] : []));
  return { ways: rated.map((r) => r.w), effort: rated[0].e?.[0] ?? null, order: rated[0].e?.[1] ?? 0, cost: prices.length ? Math.min(...prices) : null, sources: [...sources] };
}
type Pick_<K extends keyof Pick> = { [P in K]: Pick[P] };

export async function upgradeView(id: string, kind: ListKind): Promise<UpgradeView | null> {
  const [{ data: c, error }, gearQ, statsQ, talentQ, listQ, savedQ, repQ, data] = await Promise.all([
    supabase.from("characters").select("name, class, race, level, faction, main_spec, main_role, off_spec, active_spec, money_copper, purse:pvp->purse").eq("id", id).maybeSingle(),
    supabase.from("equipped_gear").select("slot, item_id, item_name, item_quality, item_icon, item_link, tooltip").eq("character_id", id),
    supabase.from("character_stats").select("stat, value").eq("character_id", id).in("stat", ["attack_power", "crit_strike"]),
    supabase.from("character_talents").select("slot, tree, talent, rank").eq("character_id", id),
    supabase.from("character_prebis").select("slot, item_id").eq("character_id", id),
    supabase.from("gear_loadouts").select("name, kind, items, active, updated_at").eq("character_id", id).order("updated_at", { ascending: false }),
    supabase.from("character_reputations").select("name, standing_label, value, max").eq("character_id", id),
    plannerData(),
  ]);
  const bad = error ?? gearQ.error ?? statsQ.error ?? talentQ.error ?? listQ.error ?? savedQ.error ?? repQ.error;
  if (bad) throw new Error(bad.message);
  if (!c) return null;

  const key = specKey(c.class, c.main_spec, c.main_role);
  const talents = (talentQ.data ?? []) as TalentRow[];
  const points: Record<string, number> = {};
  for (const t of talents) if (t.slot !== 2) points[t.tree] = (points[t.tree] ?? 0) + t.rank;
  const sets = prebuiltSetsForClass(c.class);
  const guide = sets.find((s) => s.id === suggestedSetId(sets, c.main_spec, points));
  const raiders = key ? sets.find((s) => s.id.startsWith("wcl:") && s.name.startsWith(`${specName(key)} `)) : undefined;

  // ---- Which list: the one in use, a saved one of that kind, or a guide's ----
  const saved = (savedQ.data ?? []) as { name: string; kind: ListKind; items: Entry[]; active: boolean }[];
  const active = saved.find((l) => l.active);
  const inUse = ((listQ.data ?? []) as { slot: string | null; item_id: number }[]).flatMap((r) => (r.slot ? [{ slot: r.slot, id: r.item_id }] : []));
  const other = saved.find((l) => l.kind === kind && !l.active);
  const suggestion = kind === "bis" ? raiders : guide;
  const chosen: { name: string; items: Entry[]; suggested: boolean } | null =
    inUse.length && (active?.kind ?? "prebis") === kind ? { name: active?.name ?? "Your list", items: inUse, suggested: false }
    : other ? { name: other.name, items: other.items, suggested: false }
    : suggestion ? { name: `${suggestion.name} · ${suggestion.source}`, items: suggestion.slots.map((s) => ({ slot: s.slot, id: s.pick.id })), suggested: true }
    : null;

  const gold = c.money_copper ?? 0;
  const purse = toPurse(c.purse);
  const view: UpgradeView = { spec: key ? specName(key) : c.main_spec, list: kind, listName: chosen?.name ?? null, suggested: chosen?.suggested ?? false, why: null, noGain: null, gold, rows: [], hit: null, snapT: data.snapT };
  if (c.level < 60) return { ...view, why: "This covers level 60 characters." };
  if (!chosen) return { ...view, why: "There's no list or guide for this spec yet." };

  const rows = ((gearQ.data ?? []) as GearDb[]).filter((g) => isSlot(g.slot) && g.item_id);
  const wearing = new Set(rows.map((g) => g.item_id!));
  const seen = new Set<number>();
  let list = chosen.items.filter((l) => isSlot(l.slot) && !seen.has(l.id) && seen.add(l.id));

  // Other gear for the slots still open: the guide first, then other lists for the spec
  const missing = new Set(list.filter((l) => !wearing.has(l.id)).map((l) => l.slot));
  const listed = new Set(list.map((l) => l.id));
  const others = new Map<string, { id: number; slot: string; group: "guide" | "other"; from: string }>();
  const taken = new Set<number>();
  const specSets = key ? sets.filter((s) => s.name === specName(key) || s.name.startsWith(`${specName(key)} (`)) : [];
  for (const s of new Set([...(guide ? [guide] : []), ...specSets]))
    for (const x of s.slots)
      if (missing.has(x.slot))
        for (const i of [x.pick, ...x.alts])
          if (!listed.has(i.id) && !wearing.has(i.id) && !taken.has(i.id)) {
            taken.add(i.id);
            others.set(`${x.slot}|${i.id}`, { id: i.id, slot: x.slot, group: s === guide ? "guide" : "other", from: s.id.startsWith("wcl:") ? "Worn by top raiders" : `${s.source}'s ${s.name} list` });
          }

  const faction = c.faction ?? RACE_FACTION[c.race] ?? null;
  const reps = (repQ.data ?? []) as RepRow[];
  const ids = [...new Set([...list.map((l) => l.id), ...[...others.values()].map((o) => o.id)])];
  const [got, actions, m, who] = await Promise.all([foreverGear([...ids, ...rows.map((g) => g.item_id!)]), goalActions(ids, faction, c.name), marketFor(faction), crafters()]);
  // A two-hander leaves no room for an off hand
  const mainId = list.find((l) => l.slot === "Main Hand")?.id;
  const mainTarget = mainId ? got.get(mainId) : undefined;
  if (mainTarget?.twoHand) list = list.filter((l) => l.slot !== "Off Hand");
  const offTarget = got.get(list.find((l) => l.slot === "Off Hand")?.id ?? 0);

  const worn: Worn = {};
  for (const g of rows) {
    const live = got.get(g.item_id!);
    const lines = Array.isArray(g.tooltip) ? (g.tooltip as string[]) : [];
    // "... of the Bear": only the game knows which stats it rolled
    worn[g.slot] = lines.length && (!live || (g.item_name && g.item_name !== live.name))
      ? gearItem(g.item_id!, g.item_name ?? lines[0], live?.color ?? "#ffffff", live?.icon ?? null, lines)
      : live;
  }

  // ---- The damage estimate, where there is one ----
  const stat = (s: string) => Number(statsQ.data?.find((x) => x.stat === s)?.value ?? 0);
  const ap = stat("attack_power");
  view.noGain = !key || roleOf(key) !== "melee" || c.class === "Druid" || /tank|heal/i.test(c.main_role ?? "")
    ? "Damage gains are only estimated for melee damage specs so far."
    : !ap || !worn["Main Hand"]?.weapon ? `Damage gains need ${c.name}'s attack power and main weapon, which come with the next sync.` : null;
  const bare = deriveStats({ level: c.level, cls: c.class, race: c.race, gear: [], talents, talentSlot: c.off_spec && c.active_spec === 2 ? 2 : 1 });
  const sheet: Sheet = { cls: c.class, level: c.level, ap, crit: stat("crit_strike"), otherHit: bare.hit };
  // Enchants now worn stay in the sums on both sides: they carry over to a new item
  const now = totalsOf(worn);
  const index = (w: Worn, extra: Parameters<typeof totalsOf>[1] = [], haste = 0) => meleeIndex(sheet, now, { totals: totalsOf(w, extra), main: w["Main Hand"], off: w["Off Hand"], haste });
  const before = view.noGain ? 0 : index(worn);
  const pct = (n: number) => Math.round((n / before - 1) * 1000) / 10;

  // A one-hander for someone using a two-hander is only fair to judge with its off hand
  const pair = worn["Main Hand"]?.twoHand && mainTarget && !mainTarget.twoHand && offTarget ? { "Main Hand": mainTarget, "Off Hand": offTarget } : null;
  const judge = (item: GearItem, spots: string[]) => {
    const both = pair && (item === mainTarget || item === offTarget);
    const tries = spots.map((s) => {
      const w = swapped(worn, both ? pair : { [s]: item }, new Set());
      return { s, w, gain: view.noGain ? null : pct(index(w)) };
    });
    return { ...tries.reduce((a, b) => ((b.gain ?? 0) > (a.gain ?? 0) ? b : a)), note: both ? `Judged together with ${item === mainTarget ? offTarget!.name : mainTarget!.name}` : null };
  };
  const pickOf = (item: GearItem, spots: string[]): { spot: string; pick: Pick } => {
    const { s, w, gain, note } = judge(item, spots);
    const d = compare(now, totalsOf(w));
    const rep = repFor(item, faction, reps);
    const changes = [
      ...(item.weapon && worn[s]?.weapon ? [`${item.weapon.dps} weapon DPS, from ${worn[s]!.weapon!.dps}`] : []),
      ...[...d.stats, ...d.bonuses].filter((x) => SHOWN.includes(x.key) && x.to !== x.from).map((x) => `${x.to > x.from ? "+" : "−"}${Math.round(Math.abs(x.to - x.from) * 10) / 10}${x.unit} ${x.label}`),
    ];
    const notCounted = [...d.effectsGained.map((e) => e.text), ...d.effectsLost.map((e) => `Loses ${e.name}: ${e.text}`)];
    return { spot: s, pick: { id: item.id, name: item.name, color: item.color, icon: item.icon, gain, changes, notCounted, setsLost: d.setsLost, setsGained: d.setsGained, note, rep, ...waysFor(actions[item.id], rep, gold, purse, id, data) } };
  };

  // ---- Enchants worth adding to what's worn ----
  const open = list.filter((l) => !wearing.has(l.id));
  const wants = new Map(open.map((w) => [w.slot, { id: w.id, name: got.get(w.id)?.name ?? "another item" }]));
  const enchants = new Map<string, EnchantPick>();
  for (const r of key ? enchantRows(key, rows, wants, m, who) : []) {
    if (r.optional || r.status === "best" || r.status === "good") continue;
    const g = rows.find((x) => x.slot === r.slot)!;
    const type = kindOf(r.slot, g.tooltip);
    const a = advise(key!, r.slot, type);
    const best = ENCHANTS.find((e) => e.id === r.best.id && e === a?.best);
    if (!a || !best) continue;
    const had = statusOf(a, r.slot, type, enchantId(g.item_link)).now;
    const as = (e: typeof best) => enchantAsItem(e, r.slot);
    // The one on now is already in the character sheet
    const gain = view.noGain ? null
      : had ? pct(before + index(worn, [as(best)], hasteOf(best)) - index(worn, [as(had)], hasteOf(had)))
      : pct(index(worn, [as(best)], hasteOf(best)));
    const o = r.best;
    const way: Way = o.by === "reward" ? { how: "reward", from: o.from ?? "a quest or reputation" }
      : o.cost !== null ? { how: "gold", copper: o.cost, via: o.by === "item" ? "auction" : "craft", who: o.makers[0] ?? null, recipe: o.recipe }
      : o.short.length ? { how: "make", prof: "Enchanting", who: o.makers[0] ?? null, short: o.short } : { how: "unknown" };
    enchants.set(r.slot, {
      id: o.item, name: o.name, label: o.label, now: r.now?.label ?? null, gain, way, cost: o.cost, replacing: r.replacing,
      notCounted: hasteOf(best) ? [] : totalsOf({}, [as(best)]).effects.map((e) => e.text), uses: r.pooled ? null : { n: o.uses, of: r.sample },
    });
  }

  // ---- One row per slot on the list ----
  const used = new Set<string>(); // slots spoken for, so two rings don't replace the same one
  for (const s of GEAR_SLOTS) if (worn[s] && listed.has(worn[s]!.id)) used.add(s);
  const out: SlotRow[] = [];
  for (const slot of GEAR_SLOTS) {
    const l = list.find((x) => x.slot === slot);
    const item = l && got.get(l.id);
    if (!l || !item) continue;
    const at = rows.find((g) => g.item_id === l.id)?.slot;
    const free = sameKindSlots(slot).filter((s) => !used.has(s));
    const { spot, pick } = pickOf(item, at ? [at] : free.length ? free : [slot]);
    used.add(spot);
    const alts: Alt[] = [];
    if (!at)
      for (const o of others.values()) {
        const x = o.slot === slot ? got.get(o.id) : undefined;
        if (!x) continue;
        const p = pickOf(x, [spot]).pick;
        if (p.gain !== null && p.gain < TINY) continue;
        if (o.group === "other" && p.ways[0].how === "unknown") continue;
        // Something gold can buy that the target beats, or can't be compared with
        const temporary = p.cost !== null && (p.gain === null || pick.gain === null || p.gain <= pick.gain);
        alts.push({ ...p, group: temporary ? "temporary" : o.group, from: o.from, verdict: worth(p, pick, gold) });
      }
    const top = (g: Alt["group"], n: number) => alts.filter((a) => a.group === g).sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0) || (a.cost ?? Infinity) - (b.cost ?? Infinity)).slice(0, n);
    out.push({ slot, worn: worn[spot] ? { name: worn[spot]!.name, color: worn[spot]!.color } : null, target: at ? { ...pick, gain: null, changes: [], notCounted: [], setsLost: [], setsGained: [] } : pick, done: !!at, alts: [...top("guide", 2), ...top("other", 2), ...top("temporary", 2)], enchant: enchants.get(spot) ?? null });
  }
  view.rows = out;

  if (!view.noGain) {
    const bossDef = bossLevel(c.level) * 5;
    const skillName = worn["Main Hand"]!.weapon!.skill;
    const skill = c.level * 5 + (skillName ? (now.bonuses.find((b) => b.key === `skill${skillName}`)?.value ?? 0) : 0);
    view.hit = { now: Math.round((bare.hit + (now.bonuses.find((b) => b.key === "hit")?.value ?? 0)) * 10) / 10, need: Math.round((baseMiss(skill, bossDef) + hitPenalty(skill, bossDef)) * 10) / 10 };
  }
  return view;
}
