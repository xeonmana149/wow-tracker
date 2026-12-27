// What each stat on the Stats card does, worked out from the character's
// own numbers (2026-12-04, "make all the stats like hoverable and they give
// a proper breakdown of what that statistic does and affects"). Classic
// rules; figures for other classes at level 60.
import { armorReduction, baseMiss, bossLevel, hitPenalty, resistReduction, type Derived, type Source } from "./derivedStats";

export type StatTip = {
  title: string;
  value?: string;
  about: string; // what it does, one or two sentences
  rows?: { label: string; value: string }[]; // what it adds up to for this character
  sources?: { heading: string; items: Source[]; unit?: string };
  note?: string; // small print
};

type Ctx = {
  cls: string | null | undefined;
  race: string | null | undefined;
  level: number;
  v: Record<string, number>;
  d: Derived | null;
};

const r1 = (n: number) => String(Math.round(n * 10) / 10);
const pct = (n: number) => `${r1(n)}%`;

export const AP_PER_STR: Record<string, number> = { Warrior: 2, Paladin: 2, Shaman: 2, Druid: 2 };
export const AGI_PER_CRIT: Record<string, number> = { Rogue: 29, Hunter: 53 };
export const AGI_PER_DODGE: Record<string, number> = { Rogue: 14.5, Hunter: 26.5 };
const INT_PER_SPELL_CRIT: Record<string, number> = { Mage: 59.5, Priest: 59.2, Warlock: 60.6, Druid: 60, Shaman: 59.2, Paladin: 54 };
export const NO_MANA = new Set(["Warrior", "Rogue"]);
export const CAN_PARRY = new Set(["Warrior", "Paladin", "Rogue", "Hunter"]);
export const CAN_BLOCK = new Set(["Warrior", "Paladin", "Shaman"]);

function health(sta: number) {
  return Math.min(sta, 20) + Math.max(0, sta - 20) * 10;
}
function mana(int: number) {
  return Math.min(int, 20) + Math.max(0, int - 20) * 15;
}

function offNote(d: Derived) {
  const base = "Two weapons swing 19% more often into a miss.";
  return d.offHandHit ? `${base} ${d.offHandHitFrom.map((s) => s.from).join(", ")} adds ${d.offHandHit}% hit to off-hand swings.` : base;
}

export function statTip(key: string, ctx: Ctx): StatTip | null {
  const { cls, level, v, d } = ctx;
  const c = cls ?? "";
  const bossDef = bossLevel(level) * 5;
  switch (key) {
    case "max_health":
      return {
        title: "Max Health",
        about: "How much damage you can take before you die. Mostly from Stamina: 10 health for each point past the first 20.",
        rows: v.stamina ? [{ label: `From ${v.stamina} Stamina`, value: `about ${health(v.stamina)}` }] : undefined,
      };
    case "max_mana":
      return NO_MANA.has(c)
        ? { title: "Max Mana", about: `${c}s don't use mana, so this stays at 0.` }
        : {
            title: "Max Mana",
            about: "The pool your spells cost. Mostly from Intellect: 15 mana for each point past the first 20.",
            rows: v.intellect ? [{ label: `From ${v.intellect} Intellect`, value: `about ${mana(v.intellect)}` }] : undefined,
          };
    case "movement_speed":
      return {
        title: "Movement Speed",
        about: "How fast you were moving when the addon last synced: 100% is normal running speed, 7 yards a second. A mount, a buff or gear with run speed raises it.",
        rows: v.movement_speed ? [{ label: "Yards per second", value: r1((v.movement_speed / 100) * 7) }] : undefined,
      };
    case "strength": {
      const ap = AP_PER_STR[c] ?? 1;
      const rows = [{ label: `Melee attack power (${ap} per point)`, value: `+${Math.round(v.strength * ap)}` }];
      if (CAN_BLOCK.has(c)) rows.push({ label: "Shield block value (1 per 20)", value: `+${Math.floor(v.strength / 20)}` });
      return {
        title: "Strength",
        about: `Raises melee attack power, which makes weapon hits harder. ${ap === 2 ? `${c}s get 2 attack power a point.` : `${c || "Your class"}s get 1 attack power a point.`}`,
        rows,
      };
    }
    case "agility": {
      const perCrit = AGI_PER_CRIT[c] ?? 20;
      const perDodge = AGI_PER_DODGE[c] ?? 20;
      const rows = [
        { label: `Crit chance (1% per ${perCrit})`, value: `+${pct(v.agility / perCrit)}` },
        { label: `Dodge chance (1% per ${perDodge})`, value: `+${pct(v.agility / perDodge)}` },
        { label: "Armor (2 per point)", value: `+${v.agility * 2}` },
      ];
      if (c === "Rogue" || c === "Hunter") rows.unshift({ label: "Melee attack power (1 per point)", value: `+${v.agility}` });
      if (c === "Hunter") rows.splice(1, 0, { label: "Ranged attack power (2 per point)", value: `+${v.agility * 2}` });
      else if (c === "Warrior" || c === "Rogue") rows.push({ label: "Ranged attack power (1 per point)", value: `+${v.agility}` });
      if (c === "Druid") rows.push({ label: "Attack power in Cat Form (1 per point)", value: `+${v.agility}` });
      return { title: "Agility", about: "Raises your chance to crit and to dodge, and your armor.", rows, note: "Crit and dodge per point are the level 60 figures." };
    }
    case "intellect": {
      if (NO_MANA.has(c)) return { title: "Intellect", about: `${c}s have no mana, so Intellect only makes your weapon skills go up a little faster.` };
      const per = INT_PER_SPELL_CRIT[c];
      const rows = [{ label: "Mana (15 per point past 20)", value: `+${mana(v.intellect)}` }];
      if (per) rows.push({ label: `Spell crit (1% per ${per})`, value: `+${pct(v.intellect / per)}` });
      return { title: "Intellect", about: "Raises your mana and your chance to crit with spells, and makes weapon skills go up faster.", rows, note: "Spell crit per point is the level 60 figure." };
    }
    case "stamina":
      return {
        title: "Stamina",
        about: "Raises your health: 1 health for each of the first 20 points, then 10 health a point.",
        rows: [{ label: "Health from Stamina", value: `+${health(v.stamina)}` }],
      };
    case "spirit":
      return {
        title: "Spirit",
        about: NO_MANA.has(c)
          ? "Makes your health come back faster when you're out of combat."
          : "Makes your health and mana come back faster. Mana from Spirit only flows when you haven't cast for 5 seconds. Priests and Mages get the most from it.",
      };
    case "main_hand": {
      const w = d?.mainHand;
      const min = v.main_hand_min,
        max = v.main_hand_max;
      const avg = (min + max) / 2;
      const rows = [{ label: "Average hit", value: r1(avg) }];
      if (w?.speed) {
        rows.push({ label: "Speed", value: `${w.speed.toFixed(2)} s` });
        rows.push({ label: "Damage per second", value: r1(avg / w.speed) });
      }
      if (w?.min != null && w.max != null) rows.unshift({ label: "The weapon's own damage", value: `${w.min} - ${w.max}` });
      return {
        title: "Main Hand",
        value: w ? w.name : undefined,
        about: "What one main-hand swing does before armor, with your attack power added in. Crits do double.",
        rows,
      };
    }
    case "attack_power": {
      const w = d?.mainHand;
      const dps = v.attack_power / 14;
      const rows = [{ label: "Weapon damage per second", value: `+${r1(dps)}` }];
      if (w?.speed) rows.push({ label: `Each ${w.speed.toFixed(2)} s main-hand swing`, value: `+${r1(dps * w.speed)}` });
      return {
        title: "Attack Power",
        about: "Every 14 attack power adds 1 damage per second to your weapons. It comes from Strength, Agility (some classes), gear and buffs.",
        rows,
      };
    }
    case "crit_strike": {
      return {
        title: "Crit Strike",
        about: "Your chance for a melee or ranged hit to crit, doing double damage. It comes from Agility, gear and talents.",
        sources: d && d.critFrom.length ? { heading: "From gear", items: d.critFrom, unit: "%" } : undefined,
      };
    }
    case "hit_equal":
    case "hit_boss": {
      if (!d || !d.hasGear) return { title: key === "hit_equal" ? "Hit vs equal level" : "Hit vs raid boss", about: "Your chance to hit, from gear and talents. Sync with the addon so the site can read your gear." };
      const skill = d.weaponSkill ?? level * 5;
      const dual = !!d.offHand;
      const sourcesHit = { heading: "Hit from", items: d.hitFrom, unit: "%" };
      if (key === "hit_equal") {
        const miss = Math.max(0, baseMiss(skill, level * 5) - d.hit);
        return {
          title: "Hit vs equal level",
          value: `+${pct(d.hit)}`,
          about: `Hit from gear and talents lowers your chance to miss. An enemy your level makes special attacks miss ${pct(baseMiss(skill, level * 5))} of the time before hit${dual ? ", and dual-wield swings 19% more" : ""}.`,
          rows: [
            { label: "Special attacks miss", value: pct(miss) },
            ...(dual ? [{ label: "Main-hand swings miss", value: pct(Math.max(0, baseMiss(skill, level * 5) + 19 - d.hit)) },
            { label: "Off-hand swings miss", value: pct(Math.max(0, baseMiss(skill, level * 5) + 19 - d.hit - d.offHandHit)) }] : []),
          ],
          sources: d.hitFrom.length ? sourcesHit : undefined,
          note: dual ? offNote(d) : undefined,
        };
      }
      const pen = hitPenalty(skill, bossDef);
      const base = baseMiss(skill, bossDef);
      const eff = d.hit - pen;
      const cap = Math.round((base + pen) * 10) / 10;
      return {
        title: "Hit vs raid boss",
        value: `${eff >= 0 ? "+" : ""}${pct(eff)}`,
        about: `A raid boss is level ${bossLevel(level)} with ${bossDef} defense. With ${skill} weapon skill your special attacks miss it ${pct(base)} of the time before hit${pen ? `, and your hit counts 1% less because the gap is over 10 (${bossDef - 10} weapon skill fixes that)` : ""}.`,
        rows: [
          { label: `Weapon skill${d.mainHand?.type ? ` (${d.mainHand.type})` : ""}`, value: String(skill) },
          { label: "Special attacks miss", value: pct(Math.max(0, base - eff)) },
          ...(dual ? [{ label: "Main-hand swings miss", value: pct(Math.max(0, base + 19 - eff)) },
              { label: "Off-hand swings miss", value: pct(Math.max(0, base + 19 - eff - d.offHandHit)) }] : []),
          { label: "Hit to never miss specials", value: pct(cap) },
        ],
        sources: d.hitFrom.length ? sourcesHit : undefined,
        note: dual ? offNote(d) : undefined,
      };
    }
    case "spell_hit": {
      if (!d) return null;
      return {
        title: "Spell hit",
        value: `+${pct(d.spellHit)}`,
        about: "Your extra chance to land spells. Gear and talents that just say \"chance to hit\" count for spells as well as attacks in Forever, and some add hit for spells only.",
        rows: [
          { label: "Counts for attacks too", value: pct(d.hit) },
          { label: "Spells only", value: pct(d.spellHit - d.hit) },
        ],
        sources: d.spellHitFrom.length ? { heading: "Spell hit from", items: d.spellHitFrom, unit: "%" } : undefined,
        note: d.schoolHitFrom.length ? `Not counted above: ${d.schoolHitFrom.map((s) => `${s.from}, +${s.amount}%`).join("; ")}.` : undefined,
      };
    }
    case "defense": {
      const def = v.defense;
      const bossSkill = bossDef;
      const crit = Math.max(0, 5 + (bossSkill - def) * 0.04);
      const eq = def - level * 5;
      return {
        title: "Defense",
        about: `Each point of defense over an attacker's weapon skill gives you 0.04% more dodge${CAN_PARRY.has(c) ? ", parry" : ""}${CAN_BLOCK.has(c) ? ", block" : ""} and chance to be missed, and makes them crit you 0.04% less. Each point under does the opposite.`,
        rows: [
          { label: "Over an equal-level enemy", value: `${eq >= 0 ? "+" : ""}${eq}` },
          { label: `A raid boss crits you`, value: pct(crit) },
          { label: "Defense to never be crit by bosses", value: String(Math.round(bossSkill + 5 / 0.04)) },
        ],
        sources: d && d.defenseFrom.length > 1 ? { heading: "Made of", items: d.defenseFrom } : undefined,
      };
    }
    case "dodge":
      return { title: "Dodge", about: "Your chance to dodge a melee attack and take no damage. It comes from Agility, defense, gear and talents." };
    case "parry":
      return CAN_PARRY.has(c)
        ? { title: "Parry", about: "Your chance to parry a melee attack from the front and take no damage. It comes from defense, gear and talents." }
        : { title: "Parry", about: `${c ? `${c}s can't` : "Your class can't"} parry, so this stays at 0.` };
    case "armor": {
      const at = (lvl: number) => pct(armorReduction(v.armor, lvl) * 100);
      return {
        title: "Armor",
        about: "Lowers the physical damage you take. The more armor, the more it stops, up to 75%.",
        rows: [
          { label: `From a level ${level} enemy`, value: at(level) },
          { label: `From a raid boss (level ${bossLevel(level)})`, value: at(bossLevel(level)) },
        ],
      };
    }
    case "res_arcane":
    case "res_fire":
    case "res_frost":
    case "res_nature":
    case "res_shadow": {
      const school = key.slice(4)[0].toUpperCase() + key.slice(5);
      const r = v[key];
      const at = (lvl: number) => pct(resistReduction(r, lvl) * 100);
      return {
        title: `${school} Resistance`,
        about: `Lowers the ${school.toLowerCase()} damage spells do to you, on average, and how often spells that can only land or miss land on you. The higher the caster's level, the more resistance you need.`,
        rows: [
          { label: `From a level ${level} caster`, value: at(level) },
          { label: `From a raid boss (level ${bossLevel(level)})`, value: at(bossLevel(level)) },
        ],
      };
    }
  }
  return null;
}
