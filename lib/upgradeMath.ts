// A rough estimate of how much a gear change adds to melee damage (2026-12-24,
// "upgrade priority ranking"). Pure. It uses only the game's own rules: 14
// attack power = 1 weapon DPS, a crit does double, and the chance to miss a
// raid boss (lib/hitRules.ts). It isn't a simulation: procs, Use effects,
// spell damage, mana, set bonuses that aren't plain stats and haste on items
// (an enchant's is) aren't in it, and the card says so.

import type { Price } from "./currencies";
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

// ---- What it takes to get something ---------------------------------------

export type Way =
  | { how: "gold"; copper: number; via: "auction" | "craft" | "vendor"; who: string | null; recipe: number | null }
  | { how: "run"; place: string; guide: string; raid: boolean; boss: string | null; quest: string | null; chance: number | null; forever: boolean; kills: number | null; median: number | null; friends: string[] }
  | { how: "rep" } // the reputation itself is on the item
  | { how: "tokens"; price: Price[]; held: (number | null)[]; copper: number | null; from: string } // held: null = not known
  | { how: "make"; prof: string; who: string | null; short: string[] } // crafted, but not all of it can be bought
  | { how: "reward"; from: string }
  | { how: "unknown" };
// `left`: points still to earn. `known`: the character's standing is on record
export type Rep = { faction: string; standing: string; now: string | null; left: number; known: boolean };

export const EFFORT = ["Ready now", "Some prep", "Group run", "Long grind"] as const;
export type Effort = 0 | 1 | 2 | 3;
export const SOURCES = ["Auction house", "Crafting", "Vendor", "Reputation", "Dungeon", "Raid", "Quest"] as const;
export type Source = (typeof SOURCES)[number];

// Runs to have an even chance of seeing a drop
export const evenRuns = (chance: number) => (chance >= 100 ? 1 : Math.max(1, Math.ceil(Math.log(0.5) / Math.log(1 - chance / 100))));

const BANDS: [string, number][] = [["Hated", 36000], ["Hostile", 3000], ["Unfriendly", 3000], ["Neutral", 3000], ["Friendly", 6000], ["Honored", 12000], ["Revered", 21000], ["Exalted", 0]];
export function repLeft(need: string, now: string | null, value: number, max: number): number {
  const at = BANDS.findIndex(([n]) => n === (now ?? "Neutral"));
  const to = BANDS.findIndex(([n]) => n === need);
  if (at < 0 || to < 0 || at >= to) return 0;
  return (now ? Math.max(0, max - value) : BANDS[at][1]) + BANDS.slice(at + 1, to).reduce((n, [, v]) => n + v, 0);
}

// How hard a way is for someone with this gold and standing. The second number
// orders two of the same effort. Null when there's nothing to go by.
export function effortOf(w: Way, gold: number, rep: Rep | null): [Effort, number] | null {
  const r: [Effort, number] | null = rep && rep.left > 0 ? [rep.left <= 3000 ? 1 : 3, rep.left / 3000] : null;
  const own = ((): [Effort, number] | null => {
    if (w.how === "gold") {
      const x = w.copper / Math.max(1, gold);
      return w.copper <= gold ? [w.via === "craft" ? 1 : 0, x] : [x <= 1.25 ? 1 : 3, x];
    }
    if (w.how === "rep") return [0, 0];
    if (w.how === "tokens") {
      if (w.held.some((h) => h === null)) return null;
      const short = Math.max(0, ...w.price.map((p, i) => 1 - w.held[i]! / p.n)); // share still to earn
      if ((w.copper ?? 0) > gold) return [3, short];
      return [short === 0 ? 0 : short <= 0.25 ? 1 : 2, short];
    }
    if (w.how === "make") return w.who ? [1, 1] : null;
    if (w.how === "run") {
      const n = w.quest ? 1 : w.chance ? evenRuns(w.chance) : null;
      if (n === null) return [w.raid ? 3 : 2, 5];
      return [n <= (w.raid ? 2 : 8) ? 2 : 3, w.median && !w.raid ? (n * w.median) / 3600 : n * 2];
    }
    return null;
  })();
  if (!own || !r) return own;
  return r[0] > own[0] ? r : r[0] === own[0] ? [own[0], Math.max(own[1], r[1])] : own;
}

export type Pick = {
  id: number;
  name: string;
  color: string;
  icon: string | null;
  gain: number | null; // % more damage, estimated. Null: can't be estimated
  changes: string[];
  notCounted: string[]; // effects the estimate leaves out
  setsLost: string[];
  setsGained: string[];
  note: string | null;
  ways: Way[]; // easiest first
  effort: Effort | null;
  order: number; // within the same effort
  cost: number | null; // copper, the cheapest way to pay for it
  rep: Rep | null;
  sources: Source[];
};
export type Verdict = "skip" | "think" | "fine";
export type Alt = Pick & { group: "guide" | "other" | "temporary"; from: string; verdict: { is: Verdict; why: string } | null };
export type EnchantPick = {
  id: number | null;
  name: string;
  label: string;
  now: string | null;
  gain: number | null;
  notCounted: string[];
  way: Way;
  cost: number | null;
  replacing: string | null; // the target that will replace the item it goes on
  uses: { n: number; of: number } | null;
};
export type SlotRow = {
  slot: string;
  worn: { name: string; color: string } | null;
  target: Pick;
  done: boolean;
  owned: boolean; // done, but not what they have on
  alts: Alt[];
  enchant: EnchantPick | null; // missing, or a better one exists
};
import type { ListKind } from "./bisSlots";
export type { ListKind };
export type UpgradeView = {
  spec: string | null;
  list: ListKind;
  listName: string | null;
  suggested: boolean; // a guide's set, because there's no list of that kind
  why: string | null; // why there's nothing to show
  noGain: string | null; // why gains can't be estimated
  gold: number;
  rows: SlotRow[];
  hit: { now: number; need: number } | null;
  snapT: number | null;
};

// Whether something off the list is worth its price, given how far off the
// real target is. The estimate leaves things out, so scoring higher makes it
// worth a second look and no more.
export function worth(alt: { gain: number | null; cost: number | null }, target: Pick, gold: number): { is: Verdict; why: string } | null {
  if (alt.cost === null) return null;
  const why =
    target.cost !== null && target.cost <= alt.cost ? `${target.name} costs no more than this`
    : target.effort === 0 ? `You can get ${target.name} now`
    : alt.cost > gold ? `You can't afford it yet, so ${target.name} is the better thing to save for`
    : target.effort === 1 ? `You're close to ${target.name}`
    : null;
  if (why) return alt.gain !== null && target.gain !== null && alt.gain >= target.gain + 0.5 ? { is: "think", why: `${why}, though this scores higher` } : { is: "skip", why };
  if (alt.cost > gold * 0.15) return { is: "think", why: `It's ${Math.round((100 * alt.cost) / Math.max(1, gold))}% of your gold, and it isn't on your list` };
  return target.effort === null ? { is: "think", why: `The site can't tell how far off ${target.name} is` } : { is: "fine", why: `${target.name} is ${target.effort === 3 ? "a long way off" : "still some runs away"}` };
}
