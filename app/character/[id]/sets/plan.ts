// What a set adds up to, next to what's worn now. Pure.
import { sameKindSlots } from "../../../../lib/bisSlots";
import { FOCUS, PERCENT, type GearSet, type SetsView } from "../../../../lib/gearSets";
import { gearTotals, type GearTotals, type TotalsItem } from "../../../../lib/gearTotals";

type On = { item: TotalsItem & { id: number; twoHand: boolean }; ench: TotalsItem | null };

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

export function planOf(set: GearSet, view: SetsView): Plan {
  const now = addUp(Object.values(view.worn).map((w) => ({ item: w.item, ench: w.ench?.item ?? null })));
  const totals = addUp(Object.values(planned(set, view)));
  const [a, b] = [now, totals].map((t) => new Map([...t.stats, ...t.bonuses].map((x) => [x.key, x])));
  const row = (key: string, want: number | null, lead: boolean): StatRow => {
    const t = b.get(key) ?? a.get(key);
    // A profession's own skill counts towards its total
    const base = SKILL[key] ? (view.skills[SKILL[key]] ?? 0) : 0;
    return { key, label: FOCUS[key] ?? t?.label ?? key, unit: t?.unit ?? (PERCENT.has(key) ? "%" : ""), from: (a.get(key)?.value ?? 0) + base, to: (b.get(key)?.value ?? 0) + base, want, lead };
  };
  const lead = set.focus.map((f) => row(f.k, f.want, true));
  const rest = [...new Set([...b.keys(), ...a.keys()])].filter((k) => !set.focus.some((f) => f.k === k)).map((k) => row(k, null, false));
  return { rows: [...lead, ...rest], totals };
}
