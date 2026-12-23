import "server-only";
// What to have on for a raid (2026-12-24, "optimal consumables, weapon oils,
// sharpening stones and world buffs as a separate checklist"): what top
// raiders of the role had on when the boss was pulled, from Warcraft Logs
// Forever (scripts/build-raid-buffs.mjs), with today's prices.

import raid from "./data/raid-buffs.json";
import { suggested } from "./consumables";
import type { RaidRole } from "./enchants";
import { costToBuy, craftLine, crafters, itemBasics, recipesMaking, type Market } from "./marketView";
import { raidSupplies } from "./raidSupplies";
import type { ListEntry } from "./shoppingLists";

type Raw = { id: number; name: string; use: string; bop: boolean; kind?: string; n: number };
type Role = { players: number; buffs: Raw[]; food: { text: string; n: number }[] };
export type ReadyItem = {
  key: string; id: number; name: string; icon: string | null; color: string; use: string; share: number; // % who had it
  need: number; cost: number | null; how: "auction" | "craft" | "bound" | "none"; makers: string[]; entry: ListEntry | null;
};
export type ReadyGroup = { title: string; note: string | null; items: ReadyItem[] };
export const RAID_PULLS = { pulls: raid.pulls, worldBuffs: raid.worldBuffs, fetched: raid.fetched };
const HOURS = 3;

const mins = (use: string) => { const m = /(?:for|Lasts(?: for)?) ([\d.]+) (hours?|hrs?|min)/i.exec(use); return m ? Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1) : null; };

export async function raidReady(spec: string, role: RaidRole, m: Market | null, blade: boolean | null, twoHand: boolean, dual: boolean): Promise<ReadyGroup[]> {
  const who = await crafters();
  const r = (raid.roles as unknown as Record<string, Role>)[role];
  const stones = (raid.stones as unknown as Record<string, Record<string, Raw[]>>)[spec] ?? {};
  const make = (x: Omit<Raw, "n" | "kind">, share: number, need: number): ReadyItem => {
    const b = m ? itemBasics(m, x.id) : null;
    const buy = m && !x.bop ? costToBuy(m, x.id, need) : null;
    const bought = buy && buy.got >= need ? buy.cost : null;
    const lines = m && !x.bop ? recipesMaking(x.id).map((rec) => craftLine(m, rec, who)).filter((l) => l !== null) : [];
    const line = lines.filter((l) => l.crafters.length && l.cost !== null).sort((p, q) => p.cost! - q.cost!)[0];
    const crafted = line ? Math.round(line.cost! * need) : null;
    const craft = crafted !== null && (bought === null || crafted < bought);
    return {
      key: `${x.id}`, id: x.id, name: x.name, icon: b?.icon ?? null, color: b?.color ?? "#ffffff", use: x.use, share, need,
      cost: craft ? crafted : bought, how: x.bop ? "bound" : craft ? "craft" : bought !== null ? "auction" : "none",
      makers: [...new Set(lines.flatMap((l) => l.crafters.map((c) => c.character)))],
      entry: x.bop ? null : craft ? { kind: "recipe", id: line!.recipe.id, n: Math.ceil(need / line!.yieldAvg) } : { kind: "item", id: x.id, n: need },
    };
  };
  const pct = (n: number, of: number) => Math.round((100 * n) / of);
  const buffs = r.buffs.filter((b) => pct(b.n, r.players) >= 20);
  const from = (kinds: string[]) => buffs.filter((b) => kinds.includes(b.kind!)).map((b) => make(b, pct(b.n, r.players), suggested({ group: "Elixir", mins: mins(b.use) ?? (b.kind === "Flask" ? 120 : null) }, HOURS)));

  // The food those raiders ate gives a stat, not a name: the cheapest one that gives it
  const supplies = m ? (await raidSupplies(m)).filter((s) => s.group === "Food") : [];
  const food = r.food.filter((f) => pct(f.n, r.players) >= 20).flatMap((f) => {
    const stat = /increasing your ([\w ]+)\./.exec(f.text)?.[1];
    if (!stat) return [];
    const word = stat === "Healing Power" ? /healing/i : new RegExp(stat, "i");
    const fits = supplies.filter((s) => word.test(s.use));
    const num = (s: string) => Math.max(0, ...[...s.matchAll(/\d+(?= (?!min|sec|hour))/g)].map((x) => Number(x[0])));
    const top = Math.max(0, ...fits.map((s) => num(s.use)));
    const s = fits.filter((x) => num(x.use) === top).sort((a, b) => Math.min(a.buy ?? Infinity, a.craft ?? Infinity) - Math.min(b.buy ?? Infinity, b.craft ?? Infinity))[0];
    return s ? [make({ id: s.id, name: s.name, use: s.use, bop: false }, pct(f.n, r.players), suggested({ group: "Elixir", mins: s.mins ?? 60 }, HOURS))] : [];
  });

  // Sharpening stones are for blades, weightstones for blunt weapons
  const hand = twoHand ? (stones["Main Hand alone"] ?? stones["Main Hand"]) : (stones["Main Hand"] ?? stones["Main Hand alone"]);
  const usable = (hand ?? []).filter((s) => !(blade === false && /sharpening/i.test(s.name)) && !(blade === true && /weightstone/i.test(s.name)));
  const all = (hand ?? []).reduce((n, s) => n + s.n, 0);
  const weapon = usable.slice(0, 3).filter((s) => pct(s.n, all) >= 5).map((s) => make(s, pct(s.n, all), suggested({ group: "Elixir", mins: 30 }, HOURS) * (dual ? 2 : 1)));

  return [
    { title: "Flask", note: "Only one works at a time.", items: from(["Flask"]) },
    { title: "Elixirs and buffs", note: null, items: from(["Elixir", "Other"]) },
    { title: "Food and drink", note: "Only one food buff works at a time.", items: [...food, ...from(["Drink"])] },
    { title: "Weapon", note: "Pick one. The share is of raiders who had something on their weapon.", items: weapon },
  ].filter((g) => g.items.length);
}
