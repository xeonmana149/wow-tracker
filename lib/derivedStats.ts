// Defense, hit and weapon skill worked out from a character's gear and
// talents (2026-12-04, "defense still 0 same for hit vs equal level and hit
// vs raid boss"). Forever's client has no UnitDefense, and hit chance was
// never readable in game, so the addon can't send these. The equipped
// items' own tooltips say what they add ("Equip: Increased Defense +9.",
// "Improves your chance to hit by 1.0%.", "Set: ..."), and the rest is the
// game's rules: 5 skill per level, plus what talents and racials say.

export type GearRow = { slot: string; item_name: string | null; tooltip: unknown };
export type TalentRow = { slot: number | null; tree: string; talent?: string | null; rank: number };

export type Source = { from: string; amount: number };

export type Weapon = {
  name: string;
  type: string | null; // "Axe", "Sword", "Mace", "Dagger", "Fist Weapon", "Polearm", "Staff"...
  twoHand: boolean;
  min: number | null;
  max: number | null;
  speed: number | null;
};

import druid from "./talent-data/druid.json";
import hunter from "./talent-data/hunter.json";
import mage from "./talent-data/mage.json";
import paladin from "./talent-data/paladin.json";
import priest from "./talent-data/priest.json";
import rogue from "./talent-data/rogue.json";
import shaman from "./talent-data/shaman.json";
import warlock from "./talent-data/warlock.json";
import warrior from "./talent-data/warrior.json";
import racials from "./talent-data/_racials.json";

export type Derived = {
  level: number;
  defense: number;
  defenseFrom: Source[]; // base, gear and talents
  hit: number; // % from gear and talents
  hitFrom: Source[];
  // General hit counts for spells too in Forever (a shaman's sheet showed
  // 6.1% of it plus Maelstrom Weapon's 9% as 15% spell hit), plus what's for
  // spells only
  spellHit: number;
  spellHitFrom: Source[];
  schoolHitFrom: Source[]; // only for one school, like Shadow Focus: not in spellHit
  offHandHit: number; // % more for off-hand swings only (Furious Precision)
  offHandHitFrom: Source[];
  crit: number; // % from gear alone
  critFrom: Source[];
  mainHand: Weapon | null;
  offHand: Weapon | null; // only when it's a weapon
  weaponSkill: number | null; // for the main hand
  weaponSkillFrom: Source[];
  hasGear: boolean;
};

const lines = (t: unknown): string[] => (Array.isArray(t) ? t.filter((l): l is string => typeof l === "string") : []);

// The skill a weapon type uses, as the racial and gear bonuses name them
function skillName(type: string | null, twoHand: boolean): string | null {
  if (!type) return null;
  const t = type.toLowerCase();
  if (t.includes("axe")) return twoHand ? "Two-Handed Axes" : "Axes";
  if (t.includes("sword")) return twoHand ? "Two-Handed Swords" : "Swords";
  if (t.includes("mace")) return twoHand ? "Two-Handed Maces" : "Maces";
  if (t.includes("dagger")) return "Daggers";
  if (t.includes("fist")) return "Fist Weapons";
  if (t.includes("polearm")) return "Polearms";
  if (t.includes("staff")) return "Staves";
  return null;
}

// What talents and racials add, read from their own Forever text (it
// differs from classic: Anticipation is 4 defense a rank, Furious Precision
// is off-hand hit, Dwarves get 1% hit and no race gets weapon skill)
type TalentFile = { class: string; trees: { talents: { name: string; desc: Record<string, string> }[] }[] };
const TALENT_TEXT = new Map<string, Record<string, string>>();
for (const f of [druid, hunter, mage, paladin, priest, rogue, shaman, warlock, warrior] as unknown as TalentFile[])
  for (const t of f.trees) for (const x of t.talents) TALENT_TEXT.set(`${f.class}|${x.name}`, x.desc ?? {});

// Hit for spells only. A named school ("with Holy spells") is kept apart.
function spellHitOf(text: string): { amount: number; school: string | null } | null {
  const m = text.match(/(?:chance to hit|hit chance) with (?:all )?(?:(Arcane|Fire|Frost|Holy|Nature|Shadow) )?spells by (\d+(?:\.\d+)?)%/i);
  if (m) return { amount: Number(m[2]), school: m[1] ?? null };
  // Nature's Reach: "... your offensive Balance spells by 20% and improves your chance to hit by 4%"
  const b = text.match(/offensive (\w+) spells.*chance to hit by (\d+(?:\.\d+)?)%/i);
  return b ? { amount: Number(b[2]), school: b[1] } : null;
}

type Effect = { defense: number; hit: number; offHandHit: number };
function effectOf(text: string): Effect {
  const n = (re: RegExp) => Number(text.match(re)?.[1] ?? 0);
  // "improves your chance to hit by 2%" but not "... to hit with spells by"
  // or the Balance-spells-only "Nature's Reach"
  const generalHit = /offensive [a-z ]*spells/i.test(text) ? 0 : n(/(?:improves|increases) your (?:chance to hit|hit chance) by (\d+(?:\.\d+)?)%/i);
  return {
    defense: n(/Increases your Defense Skill by (\d+)/i),
    hit: generalHit || n(/hit chance with spells and attacks by (\d+(?:\.\d+)?)%/i),
    offHandHit: n(/chance to hit with off-hand attacks by (\d+(?:\.\d+)?)%/i),
  };
}
function racialEffects(race: string | null | undefined): { name: string; e: Effect }[] {
  const abilities = (racials as unknown as { races: Record<string, { abilities: { name: string; description: string }[] }> }).races[race ?? ""]?.abilities ?? [];
  return abilities.map((a) => ({ name: a.name, e: effectOf(a.description) })).filter((x) => x.e.hit || x.e.defense);
}

function weaponOf(row: GearRow | undefined): Weapon | null {
  if (!row) return null;
  const l = lines(row.tooltip);
  const dmg = l.map((s) => s.match(/^(\d+)\s*-\s*(\d+)\s+Damage\s+Speed\s+([\d.]+)/i)).find(Boolean);
  if (!dmg) return null;
  // The type line: "One-Hand  Axe", "Two-Hand  Sword", "Main Hand  Mace"...
  const typeLine = l.find((s) => /^(One-Hand|Two-Hand|Main Hand|Off Hand)\s/i.test(s)) ?? "";
  const m = typeLine.match(/^(One-Hand|Two-Hand|Main Hand|Off Hand)\s+(.+)$/i);
  return {
    name: row.item_name ?? l[0] ?? "Weapon",
    type: m ? m[2].trim() : null,
    twoHand: /^Two-Hand/i.test(typeLine),
    min: Number(dmg[1]),
    max: Number(dmg[2]),
    speed: Number(dmg[3]),
  };
}

export function deriveStats(input: {
  level: number;
  cls: string | null | undefined;
  race: string | null | undefined;
  gear: GearRow[];
  talents: TalentRow[];
  talentSlot: number; // the active spec's slot (1 or 2)
}): Derived {
  const { level, cls, race, gear, talents, talentSlot } = input;
  const defenseFrom: Source[] = [{ from: `Base (level ${level} × 5)`, amount: level * 5 }];
  const hitFrom: Source[] = [];
  const critFrom: Source[] = [];
  const spellOnly: Source[] = [];
  const schoolHitFrom: Source[] = [];
  const addSpellHit = (text: string, from: string) => {
    const s = spellHitOf(text);
    if (s?.school) schoolHitFrom.push({ from: `${from}: ${s.school} spells only`, amount: s.amount });
    else if (s) spellOnly.push({ from, amount: s.amount });
  };
  const skillBonus: { skill: string; from: string; amount: number }[] = [];
  const setLines = new Set<string>();

  for (const row of gear) {
    const name = row.item_name ?? "an item";
    for (const raw of lines(row.tooltip)) {
      const line = raw.trim();
      const isSet = /^Set:/i.test(line);
      if (!isSet && !/^Equip:/i.test(line)) continue;
      // A set bonus shows on every piece of the set: counted once
      if (isSet) {
        if (setLines.has(line)) continue;
        setLines.add(line);
      }
      const from = isSet ? `${name} (set bonus)` : name;
      const def = line.match(/Increased Defense \+(\d+)/i);
      if (def) defenseFrom.push({ from, amount: Number(def[1]) });
      const hit = line.match(/chance to hit (?:with all spells and attacks )?by ([\d.]+)%/i);
      addSpellHit(line, from);
      if (hit && (!/spell/i.test(line) || /all spells and attacks/i.test(line))) hitFrom.push({ from, amount: Number(hit[1]) });
      const crit = line.match(/chance to get a critical strike(?: with melee and ranged attacks)? by ([\d.]+)%/i);
      if (crit && !/spell/i.test(line)) critFrom.push({ from, amount: Number(crit[1]) });
      // "Increased Axes +7." / "Increased Daggers +5, Swords +5"
      for (const m of line.matchAll(/(Two-Handed (?:Axes|Swords|Maces)|Axes|Swords|Maces|Daggers|Fist Weapons|Polearms|Staves) \+(\d+)/gi)) {
        skillBonus.push({ skill: m[1].toLowerCase(), from, amount: Number(m[2]) });
      }
    }
  }

  const offHandHitFrom: Source[] = [];
  const spec = talents.filter((t) => (t.slot === 2 ? 2 : 1) === talentSlot && t.rank > 0);
  for (const t of spec) {
    if (!t.talent || !cls) continue;
    const desc = TALENT_TEXT.get(`${cls}|${t.talent}`);
    const text = desc?.[String(t.rank)];
    if (!text) continue;
    const e = effectOf(text);
    const from = `${t.talent} (talent, ${t.rank} rank${t.rank === 1 ? "" : "s"})`;
    if (e.hit) hitFrom.push({ from, amount: e.hit });
    addSpellHit(text, from);
    if (e.defense) defenseFrom.push({ from, amount: e.defense });
    if (e.offHandHit) offHandHitFrom.push({ from, amount: e.offHandHit });
  }
  for (const r of racialEffects(race)) {
    if (r.e.hit) hitFrom.push({ from: `${r.name} (${race} racial)`, amount: r.e.hit });
    if (r.e.defense) defenseFrom.push({ from: `${r.name} (${race} racial)`, amount: r.e.defense });
  }

  const bySlot = new Map(gear.map((g) => [g.slot, g]));
  const mainHand = weaponOf(bySlot.get("Main Hand"));
  const offHand = weaponOf(bySlot.get("Off Hand"));

  let weaponSkill: number | null = null;
  const weaponSkillFrom: Source[] = [];
  const skill = mainHand ? skillName(mainHand.type, mainHand.twoHand) : null;
  if (mainHand) {
    weaponSkillFrom.push({ from: `Base (level ${level} × 5)`, amount: level * 5 });
    if (skill) for (const b of skillBonus) if (b.skill === skill.toLowerCase()) weaponSkillFrom.push({ from: b.from, amount: b.amount });
    weaponSkill = weaponSkillFrom.reduce((n, s) => n + s.amount, 0);
  }

  const sum = (s: Source[]) => Math.round(s.reduce((n, x) => n + x.amount, 0) * 10) / 10;
  return {
    level,
    defense: sum(defenseFrom),
    defenseFrom,
    hit: sum(hitFrom),
    hitFrom,
    spellHit: sum([...hitFrom, ...spellOnly]),
    spellHitFrom: [...hitFrom, ...spellOnly],
    schoolHitFrom,
    offHandHit: sum(offHandHitFrom),
    offHandHitFrom,
    crit: sum(critFrom),
    critFrom,
    mainHand,
    offHand,
    weaponSkill,
    weaponSkillFrom,
    hasGear: gear.length > 0,
  };
}

// ---- The game's combat rules, for the breakdowns -------------------------

export { baseMiss, bossLevel, hitPenalty } from "./hitRules";

// Share of physical damage armor stops from an attacker of `level`
export const armorReduction = (armor: number, level: number) => Math.min(0.75, armor / (armor + 400 + 85 * level));

// Average share of a school's spell damage a resistance stops
export const resistReduction = (resist: number, level: number) => Math.min(0.75, (resist / (level * 5)) * 0.75);
