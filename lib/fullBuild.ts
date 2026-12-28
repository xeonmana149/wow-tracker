// A character's sheet with other gear and talents on (gear sets, 2026-12-27).
// Starts from the sheet the game last gave us, takes off what the live gear
// and talents add, and puts the planned ones on. Pure.

import type { TalentBonus } from "./buildStats";
import { AGI_PER_CRIT, AGI_PER_DODGE, AP_PER_STR, CAN_BLOCK, CAN_PARRY, NO_MANA } from "./statInfo";

export type Worn = { get: (key: string) => number; spellOnlyHit: number; shield: boolean }; // gearTotals keys
export type Side = { gear: Worn; talents: TalentBonus };
type Sheet = Record<string, number>;

const RES = ["Arcane", "Fire", "Frost", "Nature", "Shadow"];
const ATTRS = ["Strength", "Agility", "Stamina", "Intellect", "Spirit"];
export const FULL_KEYS = ["Health", "Mana", ...ATTRS, "Armor", "ap", "crit", "hit", "spellHit", "spellDamage", "healing", "defense", "dodge", "parry", "block", "speed", ...RES.map((r) => `${r} Resistance`)];
const BLOCK = 5; // % with a shield, before anything else
const PER_DEFENSE = 0.04;

// `sheet` was read with `was` on; what it says with `is` on instead
export function fullStats(sheet: Sheet, c: { cls: string; level: number }, was: Side, is: Side): Map<string, number> {
  const out = new Map<string, number>();
  const dg = (key: string) => is.gear.get(key) - was.gear.get(key);
  const dt = (key: string) => (is.talents.add[key] ?? 0) - (was.talents.add[key] ?? 0);
  const up = (s: Side, key: string) => 1 + (s.talents.pct[key] ?? 0) / 100;
  // Something the sheet has, with `more` from what changed
  const swap = (key: string, more: number) => (sheet[key] / up(was, key) + more) * up(is, key) + dt(key);

  const d: Record<string, number> = {};
  for (const a of ATTRS) {
    const key = a.toLowerCase();
    const v = swap(key, dg(a));
    d[a] = v - sheet[key];
    out.set(a, v);
  }
  const int = [sheet.intellect, sheet.intellect + d.Intellect];
  const spi = [sheet.spirit, sheet.spirit + d.Spirit];
  out.set("Health", swap("max_health", 10 * d.Stamina + dg("Health")));
  if (!NO_MANA.has(c.cls)) out.set("Mana", swap("max_mana", 15 * d.Intellect + dg("Mana")));
  // Toughness counts what items give, not the rest (nor an elixir's)
  const items = (s: Side) => s.gear.get("Armor") * up(s, "armor");
  out.set("Armor", sheet.armor + items(is) - items(was) + is.gear.get("buffArmor") + 2 * d.Agility + is.talents.intArmor * int[1] - was.talents.intArmor * int[0]);
  const agiAp = c.cls === "Rogue" || c.cls === "Hunter" ? d.Agility : 0;
  out.set("ap", swap("attack_power", d.Strength * (AP_PER_STR[c.cls] ?? 1) + agiAp + dg("ap") + is.talents.intAp * int[1] - was.talents.intAp * int[0]));
  out.set("crit", sheet.crit_strike + d.Agility / (AGI_PER_CRIT[c.cls] ?? 20) + dg("crit") + dt("crit_strike"));

  const hit = (s: Side) => s.gear.get("hit") + s.talents.hit;
  out.set("hit", hit(is));
  out.set("spellHit", hit(is) + is.gear.spellOnlyHit + is.talents.spellHit);
  out.set("spellDamage", is.gear.get("spellDamage") + is.talents.intSpell * int[1] + is.talents.spiSpell * spi[1]);
  out.set("healing", is.gear.get("healing") + is.talents.intHeal * int[1] + is.talents.spiHeal * spi[1]);

  const defense = (s: Side) => c.level * 5 + s.gear.get("defense") + s.talents.defense;
  const more = (defense(is) - defense(was)) * PER_DEFENSE;
  out.set("defense", defense(is));
  out.set("dodge", sheet.dodge + d.Agility / (AGI_PER_DODGE[c.cls] ?? 20) + dg("dodge") + dt("dodge") + more);
  if (CAN_PARRY.has(c.cls) || sheet.parry > 0) out.set("parry", sheet.parry + dg("parry") + dt("parry") + more);
  if (CAN_BLOCK.has(c.cls)) out.set("block", is.gear.shield ? BLOCK + is.gear.get("block") + is.talents.block + (defense(is) - c.level * 5) * PER_DEFENSE : 0);
  out.set("speed", Math.max(is.gear.get("speed"), is.talents.add.movement_speed ?? 0)); // these don't stack
  for (const r of RES) out.set(`${r} Resistance`, (sheet[`res_${r.toLowerCase()}`] ?? 0) + dg(`${r} Resistance`) + dt(`res_${r.toLowerCase()}`));
  return new Map([...out].map(([k, v]) => [k, Math.max(0, v)]));
}

// Enough of a sheet to work from
export const canFill = (sheet: Sheet | null): sheet is Sheet =>
  !!sheet && ["strength", "agility", "stamina", "intellect", "spirit", "max_health", "attack_power", "crit_strike", "armor", "dodge"].every((k) => Number.isFinite(sheet[k]));
