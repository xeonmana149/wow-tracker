// Two sets of gear side by side (2026-12-23, from the site review). Pure:
// the page (app/character/[id]/compare) swaps slots in the browser. It only
// adds up what the items say; it doesn't guess at DPS.

import { GEAR_SLOTS } from "./bisSlots";
import type { GearItem } from "./gearItem";
import { gearTotals, type GearTotals, type TotalsItem } from "./gearTotals";

export type Worn = Partial<Record<string, GearItem>>; // by GEAR_SLOTS name

// The same ring or trinket in the other of its two slots isn't a change
export function lineUp(from: Worn, to: Worn): Worn {
  const out = { ...to };
  for (const kind of ["Ring", "Trinket"]) {
    const [a, b] = [`${kind} 1`, `${kind} 2`];
    const same = (x: string, y: string) => !!to[x] && to[x]?.id === from[y]?.id;
    if ((same(a, b) || same(b, a)) && !same(a, a) && !same(b, b)) [out[a], out[b]] = [to[b], to[a]];
  }
  return out;
}

// `from` with the items of `to`, except the slots in `keep`. A slot `to` has
// nothing for keeps its item, and a two-hander leaves no off hand.
export function swapped(from: Worn, to: Worn, keep: ReadonlySet<string>): Worn {
  const out: Worn = {};
  for (const s of GEAR_SLOTS) out[s] = keep.has(s) ? from[s] : (to[s] ?? from[s]);
  if (out["Main Hand"]?.twoHand) out["Off Hand"] = undefined;
  return out;
}

export type Diff = { key: string; label: string; unit: "" | "%"; from: number; to: number };
export type Compared = {
  stats: Diff[];
  bonuses: Diff[];
  setsLost: string[];
  setsGained: string[];
  effectsLost: { name: string; text: string }[];
  effectsGained: { name: string; text: string }[];
};

const items = (w: Worn) => GEAR_SLOTS.flatMap((s) => w[s] ?? []);
export type Enchanted = { now?: (TotalsItem & { label: string }) | null; best?: TotalsItem & { label: string } };
// How to count enchants: not at all, what's on an item now with the best on
// new ones, or the best on everything
export type EnchantMode = "none" | "now" | "best";
export function enchantOn(e: Enchanted | undefined, mode: EnchantMode, worn: boolean) {
  return mode === "none" ? undefined : mode === "now" && worn ? e?.now : e?.best;
}
export const totalsOf = (w: Worn, enchants: TotalsItem[] = []): GearTotals => gearTotals([...items(w), ...enchants]);

export function compare(a: GearTotals, b: GearTotals): Compared {
  const diffs = (x: GearTotals["stats"], y: GearTotals["stats"]): Diff[] => {
    const [from, to] = [new Map(x.map((t) => [t.key, t])), new Map(y.map((t) => [t.key, t]))];
    // In the longer list's order, then whatever only the other has
    const [lead, rest] = x.length >= y.length ? [x, y] : [y, x];
    return [...lead, ...rest.filter((t) => !lead.some((l) => l.key === t.key))].map((t) => ({
      key: t.key, label: t.label, unit: t.unit, from: from.get(t.key)?.value ?? 0, to: to.get(t.key)?.value ?? 0,
    }));
  };
  const active = (t: GearTotals) => t.sets.flatMap((s) => s.bonuses.filter((x) => x.active).map((x) => `${s.name} (${x.pieces}): ${x.text}`));
  const [sa, sb] = [active(a), active(b)];
  const id = (e: { name: string; text: string }) => `${e.name}|${e.text}`;
  const [ea, eb] = [new Set(a.effects.map(id)), new Set(b.effects.map(id))];
  return {
    stats: diffs(a.stats, b.stats),
    bonuses: diffs(a.bonuses, b.bonuses),
    setsLost: sa.filter((s) => !sb.includes(s)),
    setsGained: sb.filter((s) => !sa.includes(s)),
    effectsLost: a.effects.filter((e) => !eb.has(id(e))),
    effectsGained: b.effects.filter((e) => !ea.has(id(e))),
  };
}
