import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prebuiltSetsForClass, suggestedSetId } from "../../../../lib/bis";
import { GEAR_SLOTS, sameKindSlots } from "../../../../lib/bisSlots";
import { cleanOwned } from "../../../../lib/ownedGear";
import { deriveStats, type TalentRow } from "../../../../lib/derivedStats";
import { foreverGear, foreverLevels } from "../../../../lib/foreverGear";
import { lineUp, type Enchanted, type EnchantMode, type Worn } from "../../../../lib/gearCompare";
import { ENCHANTS, advise, enchantAsItem, enchantId, kindOf, specKey, statusOf, ENCHANT_SLOTS } from "../../../../lib/enchants";
import { gearItem, type GearItem } from "../../../../lib/gearItem";
import { goalActions } from "../../../../lib/goals";
import { RACE_FACTION } from "../../../../lib/options";
import { setsOf } from "../../../../lib/gearSetStore";
import { listKind, listsOf } from "../../../../lib/trackedLists";
import { supabase } from "../../../../lib/supabase";
import { heldText, priceText, toPurse } from "../../../../lib/currencies";
import Compare, { type SwapCost } from "./Compare";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Compare gear · WoW Forever Tracker" };

type GearDbRow = { slot: string; item_id: number | null; item_name: string | null; item_quality: string | null; item_icon: string | null; item_link: string | null; tooltip: unknown };
type Pick = { slot: string; id: number };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// Items by slot; a second ring or trinket saved under one slot goes in the other
function bySlot(picks: Pick[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of picks) {
    const slot = [p.slot, ...sameKindSlots(p.slot)].find((s) => (GEAR_SLOTS as readonly string[]).includes(s) && !out.has(s));
    if (slot) out.set(slot, p.id);
  }
  return out;
}

export default async function ComparePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = [await params, await searchParams];
  const { data: c } = await supabase.from("characters").select("id, name, class, race, level, faction, main_spec, main_role, off_spec, active_spec, user_id, hidden, purse:pvp->purse, owned:pvp->owned").eq("id", id).single();
  if (!c) notFound();
  const [gearQ, prebisQ, loadoutQ, talentQ, gearSets] = await Promise.all([
    supabase.from("equipped_gear").select("slot, item_id, item_name, item_quality, item_icon, item_link, tooltip").eq("character_id", id),
    supabase.from("character_prebis").select("slot, item_id").eq("character_id", id).order("created_at"),
    supabase.from("gear_loadouts").select("id, name, items").eq("character_id", id).order("created_at"),
    supabase.from("character_talents").select("slot, tree, talent, rank").eq("character_id", id),
    c.hidden ? [] : setsOf(id, c.user_id).catch(() => []),
  ]);
  const worn = ((gearQ.data ?? []) as GearDbRow[]).filter((g) => (GEAR_SLOTS as readonly string[]).includes(g.slot));
  const talents = (talentQ.data ?? []) as TalentRow[];

  // Everything that can be on either side
  const sets = prebuiltSetsForClass(c.class);
  const points: Record<string, number> = {};
  for (const t of talents) if (t.slot !== 2) points[t.tree] = (points[t.tree] ?? 0) + t.rank;
  const lists: { key: string; label: string; picks: Pick[] }[] = [
    { key: "worn", label: "Wearing now", picks: worn.flatMap((g) => (g.item_id ? [{ slot: g.slot, id: g.item_id }] : [])) },
    { key: "prebis", label: "Own list", picks: (prebisQ.data ?? []).flatMap((r) => (r.slot ? [{ slot: r.slot as string, id: r.item_id as number }] : [])) },
    ...(loadoutQ.data ?? []).map((l) => ({ key: `l-${l.id}`, label: `Loadout: ${l.name}`, picks: (l.items ?? []) as Pick[] })),
    ...gearSets.map((s) => ({ key: `g-${s.id}`, label: `Gear set: ${s.name}`, picks: Object.entries(s.slots).flatMap(([slot, x]) => (x.id ? [{ slot, id: x.id }] : [])) })),
    ...sets.map((s) => ({ key: `s-${s.id}`, label: `${s.name} set (${s.source})`, picks: s.slots.map((x) => ({ slot: x.slot, id: x.pick.id })) })),
  ].filter((l) => l.picks.length);

  // ?try=<item>&slot=<slot>: what they're wearing with one item swapped in
  // (the right-click menu on items)
  const trying = Number(one(sp.try));
  const trySlot = one(sp.slot);
  if (Number.isInteger(trying) && trying > 0 && (GEAR_SLOTS as readonly string[]).includes(trySlot)) {
    const t = (await foreverGear([trying])).get(trying);
    if (t)
      lists.push({
        key: "try",
        label: `Wearing now, with ${t.name}`,
        picks: [{ slot: trySlot, id: trying }, ...(lists.find((l) => l.key === "worn")?.picks ?? []).filter((p) => p.slot !== trySlot && !(t.twoHand && p.slot === "Off Hand"))],
      });
  }

  const first = (keys: string[], not?: string) => [...keys, ...lists.map((l) => l.key)].find((k) => k !== not && lists.some((l) => l.key === k));
  const a = first([one(sp.a), "worn", "prebis"]);
  // Without a choice, the list being tracked
  const tracked = one(sp.b) ? null : (await listsOf([id], await listKind())).get(id);
  const b = first([one(sp.b), tracked?.key ?? "", "prebis", `s-${suggestedSetId(sets, c.main_spec, points)}`], a);
  const back = <Link href={`/character/${id}`} className="text-sm text-amber-300 hover:underline">← {c.name}</Link>;
  if (!a || !b)
    return (
      <main className="mx-auto max-w-[1300px] p-4 md:p-6">
        {back}
        <h1 className="mt-2 text-3xl font-bold">Compare gear</h1>
        <p className="mt-3 text-gray-400">There&apos;s nothing to compare yet. Sync {c.name}&apos;s gear or fill in the Pre-BiS list first.</p>
      </main>
    );

  const [pa, pb] = [a, b].map((k) => bySlot(lists.find((l) => l.key === k)!.picks));
  const all = [...new Set([...pa.values(), ...pb.values()])];
  const [got, levels] = await Promise.all([foreverGear(all), foreverLevels(all)]);
  const missing: string[] = [];
  const build = (picks: Map<string, number>, isWorn: boolean): Worn => {
    const out: Worn = {};
    for (const [slot, itemId] of picks) {
      let item: GearItem | undefined = got.get(itemId);
      const w = isWorn ? worn.find((g) => g.slot === slot && g.item_id === itemId) : undefined;
      const lines = Array.isArray(w?.tooltip) ? (w.tooltip as string[]) : [];
      // "... of the Bear": only the game knows which stats it rolled
      if (w && lines.length && (!item || (w.item_name && w.item_name !== item.name)))
        item = gearItem(itemId, w.item_name ?? lines[0], w.item_quality ? `#${w.item_quality.replace(/^#/, "")}` : (item?.color ?? "#ffffff"), item?.icon ?? (w.item_icon?.startsWith("http") ? w.item_icon : null), lines);
      if (item) out[slot] = item;
      else missing.push(`${slot} (item ${itemId})`);
    }
    return out;
  };
  const from = build(pa, a === "worn");
  const to = lineUp(from, build(pb, b === "worn"));

  // The enchant on each worn item, and the best one for every item
  const enchants: Record<string, Enchanted> = {};
  const spec = c.level >= 60 ? specKey(c.class, c.main_spec, c.main_role) : null;
  if (spec)
    for (const side of [from, to])
      for (const slot of ENCHANT_SLOTS) {
        const item = side[slot];
        if (!item) continue;
        const w = worn.find((g) => g.slot === slot && g.item_id === item.id);
        const kind = kindOf(slot, item.hand ? [item.hand] : w?.tooltip);
        const advice = advise(spec, slot, kind);
        if (!advice) continue;
        const now = w ? statusOf(advice, slot, kind, enchantId(w.item_link)).now : null;
        enchants[`${slot}|${item.id}`] = { ...(advice.optional ? {} : { best: enchantAsItem(advice.best, slot) }), ...(w ? { now: now ? enchantAsItem(now, slot) : null } : {}) };
      }

  // A gear set names its own enchants
  for (const k of [a, b]) {
    const g = gearSets.find((s) => k === `g-${s.id}`);
    for (const [slot, x] of Object.entries(g?.slots ?? {})) {
      const e = x.ench ? ENCHANTS.find((n) => n.id === x.ench) : null;
      if (x.id && e) enchants[`${slot}|${x.id}`] = { ...enchants[`${slot}|${x.id}`], best: enchantAsItem(e, slot) };
    }
  }

  // What the items on the right that they don't have would cost
  const have = new Set([...worn.map((g) => g.item_id), ...cleanOwned(c.owned)]);
  const need = [...new Set(Object.values(to).flatMap((i) => (i && !have.has(i.id) ? [i.id] : [])))];
  const actions = need.length ? await goalActions(need, c.faction ?? RACE_FACTION[c.race] ?? null, c.name).catch(() => null) : {};
  const purse = toPurse(c.purse);
  const costs: Record<number, SwapCost> = {};
  for (const itemId of have) if (itemId) costs[itemId] = { how: "have" };
  if (actions)
    for (const itemId of need) {
      const x = actions[itemId];
      const ways = [
        x?.buy ? { how: "auction" as const, copper: x.buy, who: null } : null,
        x?.craft?.cost && x.craft.crafters.length ? { how: "craft" as const, copper: x.craft.cost, who: x.craft.crafters[0].character } : null,
        x?.vendor?.copper && !x.vendor.tokens ? { how: "vendor" as const, copper: x.vendor.copper, who: x.vendor.name } : null,
      ].filter((w) => w !== null).sort((p, q) => p.copper - q.copper);
      costs[itemId] = ways[0]
        ?? (x?.vendor?.tokens ? { how: "tokens", text: `${x.vendor.tokens.map((p) => { const h = heldText(p, purse); return priceText([p]) + (h ? ` (${h.text})` : ""); }).join(" and ")} from ${x.vendor.name}` } : x?.at ? { how: "place", text: [x.at.boss ?? x.at.quest, x.at.place].filter(Boolean).join(", ") } : x?.craft ? { how: "place", text: `Crafted (${x.craft.prof}), but nobody here can make it` } : { how: "unknown" });
    }

  // Hit that isn't from gear, for the chance to miss a boss
  const bare = deriveStats({ level: c.level, cls: c.class, race: c.race, gear: [], talents, talentSlot: c.off_spec && c.active_spec === 2 ? 2 : 1 });
  const melee = ["Warrior", "Paladin", "Rogue", "Shaman", "Druid"].includes(c.class) && c.main_role !== "Healer";

  return (
    <main className="mx-auto max-w-[1300px] p-4 md:p-6">
      {back}
      <h1 className="mt-2 text-3xl font-bold">Compare gear</h1>
      <Compare
        key={`${a}|${b}`}
        choices={lists.map(({ key, label }) => ({ key, label }))}
        a={a}
        b={b}
        from={from}
        to={to}
        costs={costs}
        missing={missing}
        enchants={enchants}
        cls={c.class}
        levels={Object.fromEntries(levels)}
        startMode={(["none", "best"].includes(one(sp.enchants)) ? one(sp.enchants) : "now") as EnchantMode}
        startKeep={one(sp.keep).split(",").filter(Boolean)}
        boss={melee ? { level: c.level, otherHit: bare.hit } : null}
      />
    </main>
  );
}
