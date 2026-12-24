// An item's stats from its tooltip lines, for adding gear up (lib/gearTotals.ts)
// and comparing it (lib/gearCompare.ts). The items table can't be used for
// this: for many items it still has Classic's numbers and set bonuses.

import { parseLiveTooltip } from "./items";
import type { TotalsItem } from "./gearTotals";

export type Weapon = { min: number; max: number; speed: number; dps: number; skill: string | null };
export type GearItem = TotalsItem & {
  id: number;
  color: string;
  icon: string | null;
  weapon: Weapon | null;
  twoHand: boolean;
  rep: { faction: string; standing: string }[]; // what it takes to use it: "Frostwolf Clan", "Exalted"
  hand: string | null; // "Off Hand  Shield", "Ranged  Bow", for what can go on it (lib/enchants.ts)
};

const TYPES: [RegExp, string, string][] = [
  [/axe/i, "Axes", "Two-Handed Axes"],
  [/sword/i, "Swords", "Two-Handed Swords"],
  [/mace/i, "Maces", "Two-Handed Maces"],
  [/dagger/i, "Daggers", "Daggers"],
  [/fist/i, "Fist Weapons", "Fist Weapons"],
  [/polearm/i, "Polearms", "Polearms"],
  [/staff/i, "Staves", "Staves"],
];

export function gearItem(id: number, name: string, color: string, icon: string | null, lines: string[]): GearItem {
  const p = parseLiveTooltip(lines);
  const effects: string[] = [];
  const bonuses: string[] = [];
  const rep: GearItem["rep"] = [];
  let setLine: string | null = null;
  let hand: RegExpMatchArray | null = null;
  const held = lines.find((l) => /^(One-Hand|Two-Hand|Main Hand|Off Hand|Held in Off|Ranged)/i.test(l.trim()))?.trim() ?? null;
  for (const raw of lines) {
    // Wowhead adds "(Proc chance: 7%, 1m cooldown)" to some
    const line = raw.replace(/\s*\(Proc chance:[^)]*\)/i, "").trim();
    let m: RegExpMatchArray | null;
    if (/^(Equip|Use|Chance on hit):/i.test(line)) effects.push(line);
    else if ((m = line.match(/^Restores \+?(\d+) (mana|health) per 5 sec/i))) effects.push(`Equip: Restores ${m[1]} ${m[2].toLowerCase()} per 5 sec.`);
    else if (/^\+ ?\d+ ?- ?\d+ \w+ Damage$/i.test(line)) effects.push(line);
    else if ((m = line.match(/^\((\d+)\) Set ?: ?(.+)$/i))) bonuses.push(`(${m[1]}) Set: ${m[2]}`);
    else if ((m = line.match(/^Requires (.+) - (Friendly|Honored|Revered|Exalted)$/i))) rep.push({ faction: m[1], standing: m[2] });
    else if (/^[^(]+ \(\d+\/\d+\)$/.test(line)) setLine = line;
    else hand ??= line.match(/^(One-Hand|Two-Hand|Main Hand|Off Hand)\s+(.+)$/i);
  }
  const twoHand = /^two/i.test(hand?.[1] ?? "");
  const type = TYPES.find(([re]) => re.test(hand?.[2] ?? ""));
  const weapon =
    p.damage_min != null && p.damage_max != null && p.weapon_speed
      ? { min: p.damage_min, max: p.damage_max, speed: p.weapon_speed, dps: Math.round(((p.damage_min + p.damage_max) / 2 / p.weapon_speed) * 10) / 10, skill: type ? type[twoHand ? 2 : 1] : null }
      : null;
  return { id, name, color, icon, armor: p.armor ?? null, stats: p.stats ?? null, spell_lines: effects, item_set_line: setLine, item_set_bonuses: bonuses, weapon, twoHand, rep, hand: held };
}
