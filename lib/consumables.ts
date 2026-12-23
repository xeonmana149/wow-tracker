// What to bring to a raid (2026-12-24): every craftable consumable worth
// having at 60, sorted by who its effect helps. Effects are Wowhead's Forever
// tooltips (scripts/build-consumables.mjs).

import data from "./data/consumables.json";

export type RaidRole = "melee" | "ranged" | "caster" | "healer" | "tank";
export type Group = "Flask" | "Elixir" | "Food" | "Weapon" | "Potion" | "Protection" | "Bandage";
export const RAID_ROLES: [RaidRole, string][] = [["melee", "Melee"], ["ranged", "Hunter"], ["caster", "Caster"], ["healer", "Healer"], ["tank", "Tank"]];
export const GROUPS: Group[] = ["Flask", "Elixir", "Food", "Weapon", "Potion", "Protection", "Bandage"];

export type Consumable = { id: number; name: string; group: Group; level: number; use: string; roles: RaidRole[]; mins: number | null };

const MIN_LEVEL = 35;
const ALL: RaidRole[] = ["melee", "ranged", "caster", "healer", "tank"];
const HELPS: [RegExp, RaidRole[]][] = [
  [/\bStrength\b/, ["melee", "tank"]],
  [/\bAgility\b/, ["melee", "ranged", "tank"]],
  [/melee attack power|sharp weapon|blunt weapon|melee weapon|dodged or parried/i, ["melee", "tank"]],
  [/(?<!melee )attack power/i, ["melee", "ranged", "tank"]],
  [/\bRage\b/, ["melee", "tank"]],
  [/\d% (Hit Chance|Haste|Critical Strike)/i, ["melee", "ranged", "caster", "healer", "tank"]],
  [/spell damage|magical spells|spell (shadow|holy) damage|nature spell damage/i, ["caster"]],
  [/healing (done|power|spells)|spell healing|damage and healing|increases healing/i, ["healer"]],
  [/\bIntellect\b|\bMana\b/i, ["caster", "healer", "ranged"]],
  [/\bSpirit\b/, ["healer", "caster"]],
  [/maximum health|armor by|\bArmor\b|\bStamina\b/i, ["tank"]],
  [/immune to physical|resistance to all|Restores [\d]+ to [\d]+ health|Heals \d+ damage/i, ALL],
];
const SKIP = /Fishing Skill|movement speed|water breathing|on the minimap|dream vision|stealth|turn to stone|dreamless|invisibility|instantly; however|instantly, however/i;

function minutes(use: string): number | null {
  const m = /(?:for|Lasts(?: for)?) ([\d.]+) (hours?|hrs?|min)/i.exec(use);
  return m ? Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1) : null;
}

export const CONSUMABLES: Consumable[] = (data.items as { id: number; name: string; group: string; level: number; use: string; bop: boolean }[])
  .filter((x) => x.level >= MIN_LEVEL && x.use && !x.bop && !SKIP.test(x.use))
  .map((x) => {
    const protection = x.group === "Potion" && /^Absorbs|^Attempts to remove|immune to Stun/i.test(x.use);
    // Food says how much health it restores too, which isn't the point of it
    const what = x.group === "Food" ? (/well fed and gain ([^.]+)/i.exec(x.use)?.[1] ?? "") : x.use;
    const roles = protection ? ALL : ALL.filter((r) => HELPS.some(([re, l]) => l.includes(r) && re.test(what)));
    return {
      id: x.id, name: x.name, group: (protection ? "Protection" : x.group) as Group, level: x.level, roles, mins: minutes(x.use),
      use: (x.group === "Food" ? `Well fed: ${what}` : x.use).replace(/\s*\(\d+ (Sec|Mins?) Cooldown\)/gi, "").replace(/\s*You can only have the effect of one flask at a time\./, ""),
    };
  })
  .filter((x) => x.roles.length > 0 && x.use !== "Well fed: ");

// How many cover a raid: one per duration for buffs; potions are a guess you can change
export const suggested = (c: Pick<Consumable, "group" | "mins">, hours: number) =>
  c.group === "Potion" || c.group === "Protection" || c.group === "Bandage" || !c.mins || c.mins < 10 ? 5 : Math.ceil((hours * 60) / c.mins);
