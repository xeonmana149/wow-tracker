// Flasks, elixirs, food and oils planned with a gear set (2026-12-28), and the
// flat stats each gives. Read from the game's own wording; anything it doesn't
// say plainly (procs, one school of magic, one zone) isn't counted. Pure.

import { CONSUMABLES } from "./consumables";

export type EatGroup = "Flask" | "Elixir" | "Food" | "Drink" | "Weapon";
export type Eat = { id: number; name: string; group: EatGroup; level: number; use: string; add: Record<string, number> };
export const EAT_GROUPS: [EatGroup, string][] = [["Flask", "Flask"], ["Elixir", "Elixirs"], ["Food", "Food"], ["Drink", "Drink"], ["Weapon", "Weapon oil or stone"]];
export const MAX_EATS = 12;

const ATTR = "Strength|Agility|Stamina|Intellect|Spirit";
// gearTotals keys, except buffArmor: armor that isn't on an item
export function flatStats(use: string): Record<string, number> {
  const text = use.replace(/While in [^.]*\./g, "");
  const out: Record<string, number> = {};
  const add = (key: string, n: string | undefined) => { if (n) out[key] = Number(n); };
  const by = new RegExp(`(${ATTR})(?: and (${ATTR}))? by (\\d+)`).exec(text);
  const of = new RegExp(`(\\d+) (${ATTR})(?: and (${ATTR}))?`).exec(text);
  if (by) { add(by[1], by[3]); if (by[2]) add(by[2], by[3]); }
  else if (of) { add(of[2], of[1]); if (of[3]) add(of[3], of[1]); }
  add("Health", /maximum health by (\d+)/i.exec(text)?.[1] ?? /(\d+) Maximum Health/i.exec(text)?.[1]);
  add("Mana", /maximum mana by (\d+)/i.exec(text)?.[1]);
  add("buffArmor", /\barmor by (\d+)/i.exec(text)?.[1] ?? /(\d+) Armor\b/.exec(text)?.[1]);
  add("ap", /attack power by (\d+)(?! against)/i.exec(text)?.[1] ?? /(\d+) Attack Power/.exec(text)?.[1]);
  add("spellDamage", /(?:magical spells and effects|Increases spell damage|increases spell damage and healing) by up to (\d+)/i.exec(text)?.[1] ?? /(\d+) Spell Damage/.exec(text)?.[1]);
  add("healing", /(?:healing done by spells and effects|spell damage and healing|effect of healing spells|increases healing) by up to (\d+)/i.exec(text)?.[1] ?? /(\d+) Healing Power/.exec(text)?.[1]);
  add("crit", /(?:critical hit|critically hit|critical chance on a melee weapon) by (\d+)%/i.exec(text)?.[1] ?? /(\d+)% Critical Strike chance/i.exec(text)?.[1]);
  add("spellCrit", /Spell Critical chance by (\d+)%/i.exec(text)?.[1]);
  add("mp5", /(\d+) mana (?:to the caster )?(?:per|every) 5 sec/i.exec(text)?.[1]);
  add("hp5", /(\d+) health and \d+ mana every 5 sec/i.exec(text)?.[1]);
  const all = /all schools of magic by (\d+)/i.exec(text)?.[1];
  if (all) for (const r of ["Arcane", "Fire", "Frost", "Nature", "Shadow"]) add(`${r} Resistance`, all);
  return out;
}

// Used on real Forever raids (lib/data/raid-buffs.json), but not craftable
const OTHERS: Omit<Eat, "level">[] = [
  { id: 12820, name: "Winterfall Firewater", group: "Elixir", use: "Increases your melee attack power by 35 for 30 min.", add: { ap: 35 } },
  { id: 12451, name: "Juju Power", group: "Elixir", use: "Increases Strength by 30 for 30 min.", add: { Strength: 30 } },
  { id: 12460, name: "Juju Might", group: "Elixir", use: "Increases attack power by 40 for 10 min.", add: { ap: 40 } },
  { id: 8410, name: "R.O.I.D.S.", group: "Elixir", use: "Increases Strength by 25 for 60 minutes.", add: { Strength: 25 } },
  { id: 8412, name: "Ground Scorpok Assay", group: "Elixir", use: "Increases Agility by 25 for 60 minutes.", add: { Agility: 25 } },
  { id: 8423, name: "Cerebral Cortex Compound", group: "Elixir", use: "Increases Intellect by 25 for 60 minutes.", add: { Intellect: 25 } },
  { id: 21151, name: "Rumsey Rum Black Label", group: "Drink", use: "Increases Stamina by 15 for 15 min.", add: { Stamina: 15 } },
  { id: 18269, name: "Gordok Green Grog", group: "Drink", use: "Increases Stamina by 10 for 15 min.", add: { Stamina: 10 } },
  { id: 18284, name: "Kreeg's Stout Beatdown", group: "Drink", use: "Increases Spirit by 25, but lowers Intellect by 5, for 15 min.", add: { Spirit: 25, Intellect: -5 } },
];
export const EATS: Eat[] = [
  ...CONSUMABLES.flatMap((c): Eat[] => {
    if (c.group !== "Flask" && c.group !== "Elixir" && c.group !== "Food" && c.group !== "Weapon") return [];
    if (/ against /.test(c.use)) return [];
    const add = flatStats(c.use);
    return Object.keys(add).length ? [{ id: c.id, name: c.name, group: c.group, level: c.level, use: c.use, add }] : [];
  }),
  ...OTHERS.map((o) => ({ ...o, level: 0 })),
];
const BY_ID = new Map(EATS.map((e) => [e.id, e]));
export const eatsOf = (ids: number[]): Eat[] => ids.flatMap((id) => BY_ID.get(id) ?? []);

// What they add together: one of everything but elixirs, and where two elixirs
// raise the same stat only the stronger counts
export function eatStats(ids: number[]): Record<string, number> {
  const out: Record<string, number> = {};
  const elixirs: Record<string, number> = {};
  const had = new Set<EatGroup>();
  for (const e of eatsOf(ids)) {
    if (e.group === "Elixir") {
      for (const [k, v] of Object.entries(e.add)) elixirs[k] = Math.max(elixirs[k] ?? v, v);
      continue;
    }
    if (had.has(e.group)) continue;
    had.add(e.group);
    for (const [k, v] of Object.entries(e.add)) out[k] = (out[k] ?? 0) + v;
  }
  for (const [k, v] of Object.entries(elixirs)) out[k] = (out[k] ?? 0) + v;
  return out;
}
// Adds one to a set's list; a second flask, food, drink or oil takes the first one's place
export function withEat(ids: number[], id: number): number[] {
  const e = BY_ID.get(id);
  if (!e || ids.includes(id)) return ids;
  return [...ids.filter((x) => e.group === "Elixir" || BY_ID.get(x)?.group !== e.group), id].slice(0, MAX_EATS);
}
