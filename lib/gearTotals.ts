// What a list of items adds up to (2026-12-09, Pre-BiS card: "a summary of
// the set bonuses, and like extra crit chance, hit chance, any special
// effects, equip passives and all bonus stats added up too").
//
// Works from Forever's own tooltips (lib/foreverGear.ts): stats, armor,
// spell_lines (the item's Equip:, Use: and Chance on hit: lines) and its set
// (item_set_line, e.g. "Soulforge Armor (0/8)", and item_set_bonuses,
// "(2) Set: ..."). Not the items table, which has Classic's for many.

// The columns of items this needs, for a character_prebis select
export const PREBIS_SELECT =
  "id, item_id, slot, items(name, quality_color, icon, icon_name)";

export type TotalsItem = {
  name: string;
  armor?: number | null;
  stats?: { type: string; value: number }[] | null;
  spell_lines?: string[] | null;
  item_set_line?: string | null;
  item_set_bonuses?: string[] | null;
};

export type Total = { key: string; label: string; value: number; unit: "" | "%"; from: { name: string; value: number }[] };
export type SetSummary = { name: string; have: number; max: number | null; bonuses: { pieces: number; text: string; active: boolean }[] };
export type GearTotals = {
  stats: Total[]; // Strength, Stamina, ..., Armor, resistances
  bonuses: Total[]; // hit, crit, attack power, spell power, ...
  sets: SetSummary[];
  effects: { name: string; text: string }[]; // lines that aren't a plain number
};

// Equip lines that are a plain bonus. The first pattern that matches a line
// (or a part of a set bonus joined by "and") is what it gives.
const RULES: { key: string; label: string; unit: "" | "%"; re: RegExp; also?: string }[] = [
  { key: "hit", label: "Hit", unit: "%", re: /chance to hit with all spells and attacks by ([\d.]+)%/i, also: "spellHit" },
  { key: "spellHit", label: "Spell hit", unit: "%", re: /chance to hit with spells by ([\d.]+)%/i },
  { key: "hit", label: "Hit", unit: "%", re: /chance to hit by ([\d.]+)%/i },
  { key: "crit", label: "Crit", unit: "%", re: /critical strike with all spells and attacks by ([\d.]+)%/i, also: "spellCrit" },
  { key: "spellCrit", label: "Spell crit", unit: "%", re: /critical strike with spells by ([\d.]+)%/i },
  { key: "crit", label: "Crit", unit: "%", re: /chance to get a critical strike(?: with melee and ranged attacks)? by ([\d.]+)%/i },
  { key: "rangedAp", label: "Ranged attack power", unit: "", re: /^\+(\d+) ranged Attack Power$/i },
  { key: "ap", label: "Attack power", unit: "", re: /^\+(\d+) Attack Power$/i },
  // healer gear: "Increases healing done by up to 18 and damage done by up to 6 for all magical spells and effects"
  { key: "healDmg", label: "", unit: "", re: /healing done by up to (\d+) and damage done by up to (\d+) for all magical spells/i },
  { key: "spellDamage", label: "Spell damage", unit: "", re: /damage and healing done by magical spells and effects by up to (\d+)$/i, also: "healing" },
  { key: "healing", label: "Healing", unit: "", re: /healing done by spells and effects by up to (\d+)$/i },
  { key: "healing", label: "Healing", unit: "", re: /^up to (\d+) increased healing( from spells)?$/i },
  { key: "spellDamage", label: "Spell damage", unit: "", re: /^up to (\d+) increased damage( from spells)?$/i },
  { key: "spellDamage", label: "Spell damage", unit: "", re: /damage done by magical spells and effects by up to (\d+)$/i },
  { key: "rangedHit", label: "Ranged hit", unit: "%", re: /chance to hit with ranged weapons by ([\d.]+)%/i },
  { key: "expertise", label: "Less often dodged or parried", unit: "%", re: /Reduces chance to be Dodged or Parried by ([\d.]+)%/i },
  { key: "spellPen", label: "Spell penetration", unit: "", re: /Your spells pierce (\d+) Magical Resistance/i },
  { key: "schoolDamage", label: "", unit: "", re: /damage done by (Arcane|Fire|Frost|Holy|Nature|Shadow) spells and effects by up to (\d+)/i },
  { key: "mp5", label: "Mana every 5 sec", unit: "", re: /Restores (\d+) mana per 5 sec/i },
  { key: "hp5", label: "Health every 5 sec", unit: "", re: /Restores (\d+) health per 5 sec/i },
  { key: "defense", label: "Defense", unit: "", re: /Increased Defense \+(\d+)/i },
  { key: "dodge", label: "Dodge", unit: "%", re: /chance to dodge an attack by ([\d.]+)%/i },
  { key: "parry", label: "Parry", unit: "%", re: /chance to parry an attack by ([\d.]+)%/i },
  { key: "block", label: "Block", unit: "%", re: /chance to block attacks with a shield by ([\d.]+)%/i },
  { key: "blockValue", label: "Block value", unit: "", re: /block value of your shield by (\d+)/i },
  { key: "spellPen", label: "Spell penetration", unit: "", re: /Decreases the magical resistances of your spell targets by (\d+)$/i },
  { key: "armor", label: "Armor", unit: "", re: /^\+(\d+) Armor\.?$/i },
  { key: "allRes", label: "All resistances", unit: "", re: /\+(\d+) All Resistances/i },
  { key: "skill", label: "", unit: "", re: /Increased (Two-Handed (?:Axes|Swords|Maces)|Axes|Swords|Maces|Daggers|Fist Weapons|Polearms|Staves|Bows|Guns|Crossbows) \+(\d+)/i },
  // Gathering and getting about (gear sets)
  { key: "prof", label: "", unit: "", re: /^(?:Increased )?(Fishing|Mining|Herbalism|Skinning) \+(\d+)$/i },
  { key: "profEnchant", label: "", unit: "", re: /^Permanently enchant gloves to grant \+(\d+) (fishing|mining|herbalism|skinning) skill$/i },
  { key: "speed", label: "Movement speed", unit: "%", re: /^Permanently enchant boots to increase movement speed by ([\d.]+)%$/i },
  { key: "speed", label: "Movement speed", unit: "%", re: /^Increases movement speed by ([\d.]+)%$/i },
  { key: "mountSpeed", label: "Mount speed", unit: "%", re: /^Increases mount speed by ([\d.]+)%$/i },
  { key: "haste", label: "Attack and casting speed", unit: "%", re: /^Permanently enchant gloves to grant a \+([\d.]+)% attack and casting speed bonus$/i },
];
const profTotal = (name: string, value: string) => {
  const p = name[0].toUpperCase() + name.slice(1).toLowerCase();
  return { key: `prof${p}`, label: `${p} skill`, unit: "" as const, value: Number(value) };
};
const STAT_ORDER = ["Strength", "Agility", "Stamina", "Intellect", "Spirit", "Armor"];
const BONUS_ORDER = ["hit", "crit", "ap", "rangedAp", "rangedHit", "expertise", "spellHit", "spellCrit", "spellDamage", "healing", "mp5", "hp5", "defense", "dodge", "parry", "block", "blockValue", "spellPen"];

// One line's plain bonuses, or null when it's something else (a proc, a
// Use:, a class-specific effect)
function bonusesOf(text: string): { key: string; label: string; unit: "" | "%"; value: number }[] | null {
  const body = text.replace(/^(Equip|Set|\(\d+\) Set):\s*/i, "").replace(/\.$/, "").trim();
  if (/^(Use|Chance on hit):/i.test(text)) return null;
  // A set bonus can give two things: "+40 Attack Power and up to 40 increased healing from spells"
  const parts = body.split(/,? and (?=up to|\+)|, (?=up to|\+)/i).map((p) => p.trim());
  const out: { key: string; label: string; unit: "" | "%"; value: number }[] = [];
  for (const part of parts) {
    const rule = RULES.find((r) => r.re.test(part));
    if (!rule) return null;
    const m = part.match(rule.re)!;
    if (rule.key === "healDmg") {
      out.push({ key: "healing", label: "Healing", unit: "", value: Number(m[1]) });
      out.push({ key: "spellDamage", label: "Spell damage", unit: "", value: Number(m[2]) });
    } else if (rule.key === "prof") out.push(profTotal(m[1], m[2]));
    else if (rule.key === "profEnchant") out.push(profTotal(m[2], m[1]));
    else if (rule.key === "schoolDamage") out.push({ key: `dmg${m[1]}`, label: `${m[1]} damage`, unit: "", value: Number(m[2]) });
    else if (rule.key === "skill") out.push({ key: `skill${m[1]}`, label: `${m[1]} skill`, unit: "", value: Number(m[2]) });
    else {
      out.push({ key: rule.key, label: rule.label, unit: rule.unit, value: Number(m[1]) });
      if (rule.also) {
        const also = RULES.find((r) => r.key === rule.also)!;
        out.push({ key: also.key, label: also.label, unit: also.unit, value: Number(m[1]) });
      }
    }
  }
  return out;
}

export function gearTotals(items: TotalsItem[]): GearTotals {
  const stats = new Map<string, Total>();
  const bonuses = new Map<string, Total>();
  const effects: { name: string; text: string }[] = [];
  const add = (into: Map<string, Total>, key: string, label: string, unit: "" | "%", value: number, name: string) => {
    const t = into.get(key) ?? { key, label, value: 0, unit, from: [] };
    t.value = Math.round((t.value + value) * 10) / 10;
    t.from.push({ name, value });
    into.set(key, t);
  };
  const addBonus = (b: { key: string; label: string; unit: "" | "%"; value: number }, name: string) => {
    if (b.key === "armor") add(stats, "Armor", "Armor", "", b.value, name);
    else if (b.key === "allRes") for (const s of ["Arcane", "Fire", "Frost", "Nature", "Shadow"]) add(stats, `${s} Resistance`, `${s} Resistance`, "", b.value, name);
    else add(bonuses, b.key, b.label, b.unit, b.value, name);
  };

  const sets = new Map<string, { have: number; max: number | null; bonuses: string[] }>();
  for (const it of items) {
    if (it.armor) add(stats, "Armor", "Armor", "", it.armor, it.name);
    for (const s of it.stats ?? []) add(stats, s.type, s.type, "", s.value, it.name);
    for (const line of it.spell_lines ?? []) {
      const b = bonusesOf(line);
      if (b) b.forEach((x) => addBonus(x, it.name));
      else effects.push({ name: it.name, text: line });
    }
    // "Soulforge Armor (0/8)"
    const m = it.item_set_line?.match(/^(.*?)\s*\(\d+\/(\d+)\)$/);
    if (m) {
      const s = sets.get(m[1]) ?? { have: 0, max: Number(m[2]), bonuses: it.item_set_bonuses ?? [] };
      s.have++;
      sets.set(m[1], s);
    }
  }

  const setList: SetSummary[] = [...sets.entries()].map(([name, s]) => ({
    name,
    have: s.have,
    max: s.max,
    bonuses: s.bonuses.map((text) => {
      const pieces = Number(text.match(/^\((\d+)\)/)?.[1] ?? 0);
      return { pieces, text: text.replace(/^\(\d+\)\s*Set:\s*/i, ""), active: s.have >= pieces };
    }),
  }));
  for (const s of setList)
    for (const b of s.bonuses.filter((x) => x.active)) {
      const parsed = bonusesOf(b.text);
      // (a proc is already shown with its set)
      if (parsed) parsed.forEach((x) => addBonus(x, `${s.name} (${b.pieces})`));
    }

  const order = (list: string[], key: string) => (list.includes(key) ? list.indexOf(key) : list.length);
  return {
    stats: [...stats.values()].sort((a, b) => order(STAT_ORDER, a.key) - order(STAT_ORDER, b.key) || a.key.localeCompare(b.key)),
    bonuses: [...bonuses.values()].sort((a, b) => order(BONUS_ORDER, a.key) - order(BONUS_ORDER, b.key) || a.key.localeCompare(b.key)),
    sets: setList.sort((a, b) => b.have - a.have),
    effects,
  };
}
