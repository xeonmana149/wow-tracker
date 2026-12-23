import "server-only";
// What to upgrade next: everything missing from a character's Pre-BiS list,
// cheaper stand-ins that gold can buy, and enchants, each with an estimated
// gain (lib/upgradeMath.ts) against what it takes to get (2026-12-24)

import { prebuiltSetsForClass, suggestedSetId } from "./bis";
import { GEAR_SLOTS, sameKindSlots } from "./bisSlots";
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
import { meleeIndex, tierOf, type Sheet, type Unscored, type Upgrade, type UpgradeView, type Way } from "./upgradeMath";

type GearDb = EnchantGear & { item_quality: string | null; item_icon: string | null };
const TINY = 0.05; // % under this is no gain worth listing
const STAND_INS = 2; // cheaper alternatives per slot
const hasteOf = (e: Enchant) => e.stats.PCT_ITEM_MOD_HASTE_RATING_SHORT ?? 0;
const SHOWN = ["Strength", "Agility", "Stamina", "Intellect", "hit", "crit", "ap", "expertise"];

function wayFor(x: GoalAction | undefined, me: string, data: PlannerData): Way {
  const gold = [
    x?.buy ? { how: "gold" as const, copper: x.buy, via: "auction" as const, who: null, recipe: null } : null,
    x?.craft?.cost && x.craft.crafters.length ? { how: "gold" as const, copper: x.craft.cost, via: "craft" as const, who: x.craft.crafters[0].character, recipe: x.craft.recipeId } : null,
    x?.vendor?.copper ? { how: "gold" as const, copper: x.vendor.copper, via: "vendor" as const, who: x.vendor.name, recipe: null } : null,
  ].filter((w) => w !== null).sort((a, b) => a.copper - b.copper);
  if (gold[0]) return gold[0];
  if (x?.vendor?.tokens) return { how: "tokens", n: x.vendor.tokens.n, token: x.vendor.tokens.name, from: x.vendor.name };
  if (x?.at) {
    const { place, guide, raid, boss, quest, chance, forever, kills } = x.at;
    const friends = data.people.filter((p) => p.id !== me && p.goals.some((g) => g.at?.place === place)).map((p) => p.name);
    return { how: "run", place, guide, raid, boss, quest, chance, forever, kills, median: data.places.find((p) => p.place === place)?.median ?? null, friends };
  }
  if (x?.craft) return { how: "unknown", text: x.craft.crafters.length ? `Crafted by ${x.craft.crafters[0].character}, but not all the materials are for sale` : `Crafted (${x.craft.prof}), and nobody here can make it` };
  return { how: "unknown", text: "The site doesn't know where this comes from" };
}

export async function upgradeView(id: string): Promise<UpgradeView | null> {
  const [{ data: c, error }, gearQ, statsQ, talentQ, listQ, data] = await Promise.all([
    supabase.from("characters").select("name, class, race, level, faction, main_spec, main_role, off_spec, active_spec, money_copper").eq("id", id).maybeSingle(),
    supabase.from("equipped_gear").select("slot, item_id, item_name, item_quality, item_icon, item_link, tooltip").eq("character_id", id),
    supabase.from("character_stats").select("stat, value").eq("character_id", id).in("stat", ["attack_power", "crit_strike"]),
    supabase.from("character_talents").select("slot, tree, talent, rank").eq("character_id", id),
    supabase.from("character_prebis").select("slot, item_id").eq("character_id", id),
    plannerData(),
  ]);
  const bad = error ?? gearQ.error ?? statsQ.error ?? talentQ.error ?? listQ.error;
  if (bad) throw new Error(bad.message);
  if (!c) return null;

  const key = specKey(c.class, c.main_spec, c.main_role);
  const talents = (talentQ.data ?? []) as TalentRow[];
  const points: Record<string, number> = {};
  for (const t of talents) if (t.slot !== 2) points[t.tree] = (points[t.tree] ?? 0) + t.rank;
  const sets = prebuiltSetsForClass(c.class);
  const set = sets.find((s) => s.id === suggestedSetId(sets, c.main_spec, points));
  const own = (listQ.data ?? []).filter((r) => r.slot) as { slot: string; item_id: number }[];
  const view: UpgradeView = {
    spec: key ? specName(key) : c.main_spec, supported: false, why: null, gold: c.money_copper ?? 0,
    from: own.length ? "list" : set ? "set" : null, setName: own.length || !set ? null : `${set.name} · ${set.source}`,
    upgrades: [], unscored: [], hit: null, snapT: data.snapT,
  };
  const stat = (s: string) => Number(statsQ.data?.find((x) => x.stat === s)?.value ?? 0);
  if (c.level < 60) return { ...view, why: "This ranks upgrades for level 60 characters." };
  if (!key || roleOf(key) !== "melee" || c.class === "Druid" || /tank|heal/i.test(c.main_role ?? ""))
    return { ...view, why: "The damage estimate only covers melee damage specs with weapons so far. Tanks, healers, casters, hunters and druids need different sums." };

  // ---- What's worn ----
  const rows = ((gearQ.data ?? []) as GearDb[]).filter((g) => (GEAR_SLOTS as readonly string[]).includes(g.slot) && g.item_id);
  const list = own.length ? own.map((o) => ({ slot: o.slot, id: o.item_id })) : (set?.slots ?? []).map((s) => ({ slot: s.slot, id: s.pick.id }));
  const wearing = new Set(rows.map((g) => g.item_id));
  const wanted = list.filter((l) => !wearing.has(l.id) && (GEAR_SLOTS as readonly string[]).includes(l.slot));
  const listed = new Set(list.map((l) => l.id));
  // Stand-ins come from this spec's guide sets, only for slots still waiting for their pick
  const open = new Set(wanted.map((w) => w.slot));
  const others = new Map<number, string>();
  for (const s of sets.filter((x) => x.id === set?.id || (x.id.startsWith("wcl:") && x.name.startsWith(`${specName(key)} `))))
    for (const x of s.slots)
      if (open.has(x.slot)) for (const i of [x.pick, ...x.alts]) if (!listed.has(i.id) && !wearing.has(i.id) && !others.has(i.id)) others.set(i.id, x.slot);

  const faction = c.faction ?? RACE_FACTION[c.race] ?? null;
  const ids = [...new Set([...wanted.map((w) => w.id), ...others.keys()])];
  const [got, actions, m, who] = await Promise.all([foreverGear([...ids, ...rows.map((g) => g.item_id!)]), goalActions(ids, faction, c.name), marketFor(faction), crafters()]);

  const worn: Worn = {};
  for (const g of rows) {
    const live = got.get(g.item_id!);
    const lines = Array.isArray(g.tooltip) ? (g.tooltip as string[]) : [];
    // "... of the Bear": only the game knows which stats it rolled
    worn[g.slot] = lines.length && (!live || (g.item_name && g.item_name !== live.name))
      ? gearItem(g.item_id!, g.item_name ?? lines[0], live?.color ?? "#ffffff", live?.icon ?? null, lines)
      : live;
  }
  const ap = stat("attack_power");
  if (!ap || !worn["Main Hand"]?.weapon) return { ...view, why: `The site needs ${c.name}'s attack power and main weapon first. They come with the next sync.` };
  const bare = deriveStats({ level: c.level, cls: c.class, race: c.race, gear: [], talents, talentSlot: c.off_spec && c.active_spec === 2 ? 2 : 1 });
  const sheet: Sheet = { cls: c.class, level: c.level, ap, crit: stat("crit_strike"), otherHit: bare.hit };

  // Enchants now worn stay in the sums on both sides: they carry over to a new item
  const now = totalsOf(worn);
  const index = (w: Worn, extra: Parameters<typeof totalsOf>[1] = [], haste = 0) => meleeIndex(sheet, now, { totals: totalsOf(w, extra), main: w["Main Hand"], off: w["Off Hand"], haste });
  const before = index(worn);
  const pct = (n: number) => Math.round((n / before - 1) * 1000) / 10;

  const upgrades: Upgrade[] = [];
  const unscored: Unscored[] = [];
  const add = (slot: string, item: GearItem, until: string | null) => {
    const action = actions[item.id];
    const way = wayFor(action, id, data);
    if (until && way.how !== "gold") return; // a stand-in is only worth it if gold gets it
    // A ring or trinket goes where it helps most, but not over one that's on the list
    const spots = sameKindSlots(slot).filter((s) => s === slot || !worn[s] || !listed.has(worn[s]!.id));
    const tries = (spots.some((s) => !worn[s] || !listed.has(worn[s]!.id)) ? spots.filter((s) => !worn[s] || !listed.has(worn[s]!.id)) : spots)
      .map((s) => { const w = swapped(worn, { [s]: item }, new Set()); return { s, w, gain: pct(index(w)) }; })
      .sort((a, b) => b.gain - a.gain);
    const { s, w, gain } = tries[0];
    const d = compare(now, totalsOf(w));
    const uncounted = [...d.effectsGained.map((e) => e.text), ...d.effectsLost.map((e) => `Loses ${e.name}: ${e.text}`)];
    const changes = [
      ...(item.weapon && worn[s]?.weapon ? [`${item.weapon.dps} weapon DPS, from ${worn[s]!.weapon!.dps}`] : []),
      ...[...d.stats, ...d.bonuses].filter((x) => SHOWN.includes(x.key) && x.to !== x.from).map((x) => `${x.to > x.from ? "+" : "−"}${Math.round(Math.abs(x.to - x.from) * 10) / 10}${x.unit} ${x.label}`),
    ];
    const base = { key: `i${item.id}`, kind: "gear" as const, id: item.id, name: item.name, color: item.color, icon: item.icon, slot: s, instead: worn[s]?.name ?? null, changes, setsLost: d.setsLost, setsGained: d.setsGained, notCounted: uncounted, until, listGain: null, way, uses: null, gain };
    if (gain >= TINY) upgrades.push({ ...base, tier: tierOf(gain, way, view.gold, false) });
    else if (!until) unscored.push(base);
  };
  for (const x of wanted) { const item = got.get(x.id); if (item) add(x.slot, item, null); }
  const pick = (slot: string) => { const l = wanted.find((x) => x.slot === slot); return l ? (got.get(l.id)?.name ?? "the item on the list") : "the item on the list"; };
  for (const [itemId, slot] of others) { const item = got.get(itemId); if (item) add(slot, item, pick(slot)); }

  // Gear that isn't on the list drops a letter, unless it scores better than the list's pick
  for (const u of upgrades.filter((x) => x.until)) {
    u.listGain = [...upgrades, ...unscored].find((x) => !x.until && x.kind === "gear" && x.name === u.until)?.gain ?? null;
    if (u.listGain === null || u.gain <= u.listGain) u.tier = tierOf(u.gain, u.way, view.gold, true);
  }

  // The best couple of stand-ins a slot, and none that are dearer than, or beaten by, the real thing for gold
  const real = upgrades.filter((u) => !u.until);
  const seen = new Map<string, number>();
  const kept = upgrades.filter((u) => u.until).sort((a, b) => b.gain - a.gain).filter((u) => {
    const cost = u.way.how === "gold" ? u.way.copper : Infinity;
    if (real.some((r) => r.name === u.until && r.way.how === "gold" && r.way.copper <= cost)) return false;
    if (upgrades.some((o) => o !== u && o.until === u.until && o.way.how === "gold" && o.way.copper <= cost && o.gain > u.gain)) return false;
    const n = seen.get(u.until!) ?? 0;
    seen.set(u.until!, n + 1);
    return n < STAND_INS;
  });

  // ---- Enchants ----
  const wants = new Map(wanted.map((w) => [w.slot, { id: w.id, name: got.get(w.id)?.name ?? "another item" }]));
  const enchants: Upgrade[] = [];
  for (const r of enchantRows(key, rows, wants, m, who)) {
    if (r.optional || r.status === "best" || r.status === "good") continue;
    const g = rows.find((x) => x.slot === r.slot)!;
    const kind = kindOf(r.slot, g.tooltip);
    const a = advise(key, r.slot, kind);
    const best = ENCHANTS.find((e) => e.id === r.best.id && e === a?.best);
    if (!a || !best) continue;
    const had = statusOf(a, r.slot, kind, enchantId(g.item_link)).now;
    const as = (e: typeof best) => enchantAsItem(e, r.slot);
    // The one on now is already in the character sheet
    const gain = had
      ? pct(before + index(worn, [as(best)], hasteOf(best)) - index(worn, [as(had)], hasteOf(had)))
      : pct(index(worn, [as(best)], hasteOf(best)));
    const o = r.best;
    const way: Way = o.by === "reward" ? { how: "reward", from: o.from ?? "a quest or reputation" }
      : o.cost !== null ? { how: "gold", copper: o.cost, via: o.by === "item" ? "auction" : "craft", who: o.makers[0] ?? null, recipe: o.recipe }
      : { how: "unknown", text: o.short.length ? `Not enough for sale: ${o.short.join(", ")}` : "No price for it right now" };
    const effects = hasteOf(best) ? [] : totalsOf({}, [as(best)]).effects.map((e) => e.text);
    const base = { key: `e${r.slot}`, kind: "enchant" as const, id: o.item, name: o.name, changes: [o.label], setsLost: [], setsGained: [], listGain: null, color: "#1eff00", icon: null, slot: r.slot, instead: r.now?.label ?? null, notCounted: effects, until: r.replacing, way, gain, uses: r.pooled ? null : { n: o.uses, of: r.sample } };
    if (gain >= TINY) enchants.push({ ...base, tier: tierOf(gain, way, view.gold, !!r.replacing) });
    else unscored.push(base);
  }

  const rank = { S: 0, A: 1, B: 2, C: 3 };
  view.upgrades = [...real, ...kept, ...enchants].sort((a, b) => rank[a.tier] - rank[b.tier] || b.gain - a.gain);
  view.unscored = unscored;
  view.supported = true;
  const bossDef = bossLevel(c.level) * 5;
  const skillName = worn["Main Hand"].weapon.skill;
  const skill = c.level * 5 + (skillName ? (now.bonuses.find((b) => b.key === `skill${skillName}`)?.value ?? 0) : 0);
  view.hit = { now: Math.round((bare.hit + (now.bonuses.find((b) => b.key === "hit")?.value ?? 0)) * 10) / 10, need: Math.round((baseMiss(skill, bossDef) + hitPenalty(skill, bossDef)) * 10) / 10 };
  return view;
}
