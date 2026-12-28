// What a set adds up to, next to what's worn now. Pure.
import type { TalentBonus } from "../../../../lib/buildStats";
import { sameKindSlots } from "../../../../lib/bisSlots";
import { canFill, FULL_KEYS, fullStats, type Worn } from "../../../../lib/fullBuild";
import { FOCUS, PERCENT, type GearSet, type SetsView } from "../../../../lib/gearSets";
import { eatStats } from "../../../../lib/setConsumables";
import { gearTotals, type GearTotals, type TotalsItem } from "../../../../lib/gearTotals";

type On = { item: TotalsItem & { id: number; twoHand: boolean; hand: string | null }; ench: TotalsItem | null };

// Wearing the set: its items in, everything else stays on
export function planned(set: GearSet, view: SetsView): Record<string, On> {
  const out: Record<string, On> = {};
  for (const [slot, w] of Object.entries(view.worn)) out[slot] = { item: w.item, ench: w.ench?.item ?? null };
  const chosen = Object.entries(set.slots).filter(([, s]) => s.id && view.items[s.id]);
  // A ring worn on the other hand moves across rather than counting twice
  for (const [slot, s] of chosen)
    for (const other of sameKindSlots(slot))
      if (other !== slot && !set.slots[other]?.id && out[other]?.item.id === s.id) {
        if (out[slot]) out[other] = out[slot];
        else delete out[other];
      }
  for (const [slot, s] of chosen) {
    const e = s.ench ? view.enchants[`${slot}|${s.ench}`] : undefined;
    // The one they wear knows its random stats
    const own = Object.values(view.worn).find((w) => w.item.id === s.id)?.item;
    out[slot] = { item: own ?? view.items[s.id!], ench: e?.item ?? null };
  }
  if (out["Main Hand"]?.item.twoHand && out["Off Hand"]) {
    if (set.slots["Off Hand"]?.id && !set.slots["Main Hand"]?.id) delete out["Main Hand"];
    else delete out["Off Hand"];
  }
  return out;
}
const addUp = (on: On[]) => gearTotals(on.flatMap((x) => (x.ench ? [x.item, x.ench] : [x.item])));

export type StatRow = { key: string; label: string; unit: "" | "%"; from: number; to: number; want: number | null; lead: boolean };
export type Plan = { rows: StatRow[]; totals: GearTotals };

const SKILL: Record<string, string> = { profFishing: "Fishing", profMining: "Mining", profHerbalism: "Herbalism", profSkinning: "Skinning" };

const NONE: TalentBonus = { add: {}, pct: {}, hit: 0, spellHit: 0, defense: 0, block: 0, intAp: 0, intSpell: 0, intHeal: 0, intArmor: 0, spiSpell: 0, spiHeal: 0 };
// What the full build's numbers come from
const wearing = (t: GearTotals, off: On | undefined): Worn => {
  const all = new Map([...t.stats, ...t.bonuses].map((x) => [x.key, x]));
  // An item that says "hit with all spells and attacks" is in both lists
  const plain = [...(all.get("hit")?.from ?? [])];
  let spellOnlyHit = 0;
  for (const s of all.get("spellHit")?.from ?? []) {
    const at = plain.findIndex((p) => p.name === s.name && p.value === s.value);
    if (at >= 0) plain.splice(at, 1);
    else spellOnlyHit += s.value;
  }
  return { get: (k) => all.get(k)?.value ?? 0, spellOnlyHit, shield: /shield/i.test(off?.item.hand ?? "") };
};
// The full build can be shown once the game's own sheet and talents have synced
export const hasFull = (view: SetsView) => canFill(view.sheet) && !!view.live;

// `full`: the whole character, with the set's talents and consumables. Otherwise just what the gear gives.
export function planOf(set: GearSet, view: SetsView, full = false): Plan {
  const on = { now: Object.fromEntries(Object.entries(view.worn).map(([s, w]): [string, On] => [s, { item: w.item, ench: w.ench?.item ?? null }])), then: planned(set, view) };
  const now = addUp(Object.values(on.now));
  const totals = addUp(Object.values(on.then));
  const [a, b] = [now, totals].map((t) => new Map([...t.stats, ...t.bonuses].map((x) => [x.key, x])));
  const row = (key: string, want: number | null, lead: boolean): StatRow => {
    const t = b.get(key) ?? a.get(key);
    // A profession's own skill counts towards its total
    const base = SKILL[key] ? (view.skills[SKILL[key]] ?? 0) : 0;
    return { key, label: FOCUS[key] ?? t?.label ?? key, unit: t?.unit ?? (PERCENT.has(key) ? "%" : ""), from: (a.get(key)?.value ?? 0) + base, to: (b.get(key)?.value ?? 0) + base, want, lead };
  };
  const lead = set.focus.map((f) => row(f.k, f.want, true));
  const rest = [...new Set([...b.keys(), ...a.keys()])].filter((k) => !set.focus.some((f) => f.k === k)).map((k) => row(k, null, false));
  if (!full || !canFill(view.sheet) || !view.live) return { rows: [...lead, ...rest], totals };

  const c = { cls: view.character.cls, level: view.character.level };
  const was = { gear: wearing(now, on.now["Off Hand"]), talents: view.live.bonus };
  const build = view.builds.find((x) => x.id === set.talents);
  const eats = eatStats(set.eats);
  const gear = wearing(totals, on.then["Off Hand"]);
  const is = { gear: { ...gear, get: (k: string) => gear.get(k) + (eats[k] ?? 0) }, talents: build?.bonus ?? view.live.bonus ?? NONE };
  const [from, to] = [fullStats(view.sheet, c, was, was), fullStats(view.sheet, c, was, is)];
  const whole = (r: StatRow): StatRow => (to.has(r.key) ? { ...r, from: from.get(r.key)!, to: to.get(r.key)! } : eats[r.key] ? { ...r, to: r.to + eats[r.key] } : r);
  const others = [...FULL_KEYS.filter((k) => to.has(k) && (from.get(k) || to.get(k))), ...new Set([...rest.map((r) => r.key), ...Object.keys(eats).filter((k) => k !== "buffArmor")].filter((k) => !to.has(k)))];
  return { rows: [...lead.map(whole), ...others.filter((k) => !set.focus.some((f) => f.k === k)).map((k) => whole(row(k, null, false)))], totals };
}
