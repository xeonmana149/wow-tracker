// A rough estimate of how much a gear change adds to melee damage (2026-12-24,
// "upgrade priority ranking"). Pure. It uses only the game's own rules: 14
// attack power = 1 weapon DPS, a crit does double, and the chance to miss a
// raid boss (lib/hitRules.ts). It isn't a simulation: procs, Use effects,
// spell damage, mana, set bonuses that aren't plain stats and haste on items
// (an enchant's is) aren't in it, and the card says so.

import type { GearItem } from "./gearItem";
import type { GearTotals } from "./gearTotals";
import { baseMiss, bossLevel, hitPenalty } from "./hitRules";
import { AGI_PER_CRIT, AP_PER_STR } from "./statInfo";

export type Sheet = { cls: string; level: number; ap: number; crit: number; otherHit: number };
export type Melee = { totals: GearTotals; main: GearItem | undefined; off: GearItem | undefined; haste?: number };

const DUAL_MISS = 19; // more misses with two weapons, for plain swings
const OFF_HAND = 0.5;
const val = (t: GearTotals, key: string) => [...t.stats, ...t.bonuses].find((x) => x.key === key)?.value ?? 0;
const share = (pct: number) => Math.max(0, Math.min(100, pct)) / 100;

// Damage an average second does, in units that only mean something compared
// with another call. `base` is the gear the sheet was read with.
export function meleeIndex(s: Sheet, base: GearTotals, m: Melee): number {
  const d = (key: string) => val(m.totals, key) - val(base, key);
  const agi = d("Agility");
  const ap = s.ap + d("Strength") * (AP_PER_STR[s.cls] ?? 1) + d("ap") + (s.cls === "Rogue" ? agi : 0);
  const crit = share(s.crit + d("crit") + agi / (AGI_PER_CRIT[s.cls] ?? 20));
  const hit = s.otherHit + val(m.totals, "hit");
  const bossDef = bossLevel(s.level) * 5;
  const lands = (w: GearItem, extra: number) => {
    const skill = s.level * 5 + (w.weapon?.skill ? val(m.totals, `skill${w.weapon.skill}`) : 0);
    const miss = Math.max(0, baseMiss(skill, bossDef) + extra - Math.max(0, hit - hitPenalty(skill, bossDef)));
    const dodge = Math.max(0, 5 + (bossDef - skill) * 0.1 - val(m.totals, "expertise"));
    return 1 - share(miss + dodge);
  };
  if (!m.main?.weapon) return 0;
  const two = !!m.off?.weapon;
  const speed = 1 + (m.haste ?? 0) / 100; // plain swings only
  const swing = (w: GearItem) => w.weapon!.dps + ap / 14;
  // Half the main hand's damage from plain swings, half from abilities, which
  // two weapons don't make miss more
  let total = swing(m.main) * (0.5 * speed * lands(m.main, two ? DUAL_MISS : 0) + 0.5 * lands(m.main, 0));
  if (two) total += OFF_HAND * speed * swing(m.off!) * lands(m.off!, DUAL_MISS);
  return total * (1 + crit);
}

// ---- Priority ------------------------------------------------------------

export type Way =
  | { how: "gold"; copper: number; via: "auction" | "craft" | "vendor"; who: string | null; recipe: number | null }
  | { how: "run"; place: string; guide: string; raid: boolean; boss: string | null; quest: string | null; chance: number | null; forever: boolean; kills: number | null; median: number | null; friends: string[] }
  | { how: "tokens"; n: number; token: string; from: string }
  | { how: "reward"; from: string }
  | { how: "unknown"; text: string };

export type Tier = "S" | "A" | "B" | "C";
export const BIG = 1.2; // % more damage
export const FAIR = 0.6;

// Runs to have an even chance of seeing a drop
export const evenRuns = (chance: number) => (chance >= 100 ? 1 : Math.max(1, Math.ceil(Math.log(0.5) / Math.log(1 - chance / 100))));

// 3 = get it now, 2 = an evening or so, 1 = a long haul
export function ease(w: Way, gold: number): number {
  if (w.how === "gold") return w.copper <= gold * 0.25 ? 3 : w.copper <= gold ? 2 : 1;
  if (w.how === "run") return w.raid ? 1 : w.quest ? 2 : w.chance && evenRuns(w.chance) <= 4 ? 2 : 1;
  return 1;
}
export function tierOf(gain: number, w: Way, gold: number, shortLived: boolean): Tier {
  const row: Tier[] = gain >= BIG ? ["B", "A", "S"] : gain >= FAIR ? ["C", "B", "A"] : ["C", "C", "C"];
  const t = row[ease(w, gold) - 1];
  return shortLived ? ({ S: "A", A: "B", B: "C", C: "C" } as const)[t] : t;
}

export type Upgrade = {
  key: string;
  kind: "gear" | "enchant";
  id: number | null; // the item, for its page
  name: string;
  color: string;
  icon: string | null;
  slot: string;
  instead: string | null; // what it replaces
  gain: number; // % more damage, estimated
  changes: string[];
  notCounted: string[]; // effects the estimate leaves out
  setsLost: string[];
  setsGained: string[];
  until: string | null; // the list item that will replace it (or the item it's on)
  listGain: number | null; // what that list item scores, for gear that isn't on the list
  way: Way;
  tier: Tier;
  uses: { n: number; of: number } | null; // enchants: top raiders who have it
};
export type Unscored = Pick<Upgrade, "key" | "kind" | "id" | "name" | "color" | "icon" | "slot" | "instead" | "changes" | "setsLost" | "setsGained" | "notCounted" | "way" | "until" | "listGain" | "uses"> & { gain: number };
export type UpgradeView = {
  spec: string | null;
  supported: boolean;
  why: string | null; // why nothing could be ranked
  gold: number;
  from: "list" | "set" | null;
  setName: string | null;
  upgrades: Upgrade[];
  unscored: Unscored[];
  hit: { now: number; need: number } | null;
  snapT: number | null;
};
