// Which enchant goes where, and which one is best (2026-12-24, "integrate
// best-in-slot enchantments"). "Best" is what the top 100 raiders of a spec on
// Warcraft Logs Forever use most in that slot (scripts/import-wcl-enchants.mts),
// or a stronger version of the same thing that a fair share of them use. It isn't a
// simulation. What each enchant does is Wowhead's Forever wording
// (scripts/build-enchants.mjs). Pure, but it carries the data: import it on
// the server only.

import enchantData from "./data/enchants.json";
import wclData from "./data/wcl-enchants.json";
import type { EnchantStatus } from "./enchantTypes";

export type Enchant = {
  id: number; name: string; label: string; text: string; icon: string | null; weapon: boolean; inv: number; sub: number;
  spell: number | null; item: number | null; prof: string | null; skill: number | null; from: string | null; off: boolean; stats: Record<string, number>;
};
type Spec = { players: number; slots: Record<string, { worn: number; enchants: [number, number][] }> };
export const ENCHANTS = enchantData.enchants as unknown as Enchant[];
const SPECS = wclData.specs as unknown as Record<string, Spec>;
export const ENCHANTS_FETCHED = wclData.fetched;

export type Kind = "armor" | "one" | "two" | "shield" | "held" | "shoot" | "none";
export type RaidRole = "tank" | "healer" | "ranged" | "caster" | "melee";

const MASK: Record<string, number> = { Head: 2, Neck: 4, Shoulders: 8, Chest: 32 | 1048576, Legs: 128, Feet: 256, Wrists: 512, Hands: 1024, Back: 65536 };
export const ENCHANT_SLOTS = ["Head", "Neck", "Shoulders", "Back", "Chest", "Wrists", "Hands", "Legs", "Feet", "Main Hand", "Off Hand", "Ranged / Relic"];
const TWO = 2 | 32 | 64 | 256 | 1024;
const ONE = 1 | 16 | 128 | 8192 | 32768;
const SHOOT = 4 | 8 | 262144;

// What kind of thing is in the slot, from its tooltip
export function kindOf(slot: string, tooltip: unknown): Kind {
  if (slot in MASK) return "armor";
  const t = (Array.isArray(tooltip) ? tooltip.filter((l) => typeof l === "string") : []).slice(0, 12).join("\n");
  if (slot === "Ranged / Relic") return /\b(Bow|Gun|Crossbow)$/m.test(t) ? "shoot" : "none";
  if (/^Two-Hand/im.test(t)) return "two";
  if (/\bShield$/m.test(t)) return "shield";
  if (/^Held in Off/im.test(t)) return "held";
  return /^(One-Hand|Main Hand|Off Hand)/im.test(t) ? "one" : "none";
}

export function fits(e: Enchant, slot: string, kind: Kind): boolean {
  if (kind === "armor") return !e.weapon && (e.inv & MASK[slot]) !== 0;
  if (kind === "shield") return !e.weapon && (e.inv === 16384 || (e.inv === 0 && (e.sub & 64) !== 0));
  if (kind === "held") return !e.weapon && e.inv === 8388608;
  if (!e.weapon) return false;
  // Scopes fit nothing else, and nothing else fits a bow or gun
  const scope = (e.sub & ~SHOOT) === 0;
  return kind === "shoot" ? scope : !scope && kind !== "none" && (e.sub & (kind === "two" ? TWO : ONE)) !== 0;
}

// a does everything b does, and more
export function beats(a: Enchant, b: Enchant): boolean {
  const kb = Object.keys(b.stats);
  if (!kb.length || !Object.keys(a.stats).length || !kb.every((k) => (a.stats[k] ?? 0) >= b.stats[k])) return false;
  return Object.keys(a.stats).some((k) => a.stats[k] > (b.stats[k] ?? 0));
}

// "Paladin/Retribution". A Druid who tanks as Feral is Warcraft Logs' Guardian.
export function specKey(cls: string, spec: string | null | undefined, role?: string | null): string | null {
  const name = (spec ?? "").replace(/\s+/g, "");
  const key = `${cls}/${cls === "Druid" && name === "Feral" && /tank/i.test(role ?? "") ? "Guardian" : name}`;
  return key in SPECS ? key : null;
}
export const specsOf = (cls: string) => Object.keys(SPECS).filter((k) => k.startsWith(`${cls}/`));
export const specName = (key: string) => key.split("/")[1].replace(/([a-z])([A-Z])/g, "$1 $2");

export function roleOf(key: string): RaidRole {
  const [cls, spec] = key.split("/");
  if (["Guardian", "Protection"].includes(spec)) return "tank";
  if (["Restoration", "Holy", "Discipline"].includes(spec)) return "healer";
  if (cls === "Hunter") return "ranged";
  return ["Mage", "Warlock", "Priest"].includes(cls) || ["Balance", "Elemental"].includes(spec) ? "caster" : "melee";
}

type Used = { worn: number; uses: Map<Enchant, number> };
function usedBy(keys: string[], slot: string, kind: Kind): Used {
  const at = slot === "Main Hand" && kind === "two" ? "Main Hand alone" : slot;
  const out: Used = { worn: 0, uses: new Map() };
  for (const k of keys) {
    const s = SPECS[k]?.slots[at];
    if (!s) continue;
    out.worn += s.worn;
    for (const [id, n] of s.enchants) {
      const e = ENCHANTS.find((x) => x.id === id && fits(x, slot, kind));
      if (e) out.uses.set(e, (out.uses.get(e) ?? 0) + n);
    }
  }
  return out;
}
const sum = (u: Used) => [...u.uses.values()].reduce((a, b) => a + b, 0);
const FEW = 10; // fewer uses than this say nothing
const SOME = 3; // seen this often among all specs: players can get it
const SHARE = 0.1;
const GOOD = 0.2; // a fifth of those who enchant the slot use it

export type Advice = { best: Enchant; uses: Map<Enchant, number>; sample: number; optional: boolean; pooled: boolean; others: Enchant[] };

export function advise(key: string, slot: string, kind: Kind): Advice | null {
  if (kind === "none") return null;
  let u = usedBy([key], slot, kind);
  let pooled = false;
  if (sum(u) < FEW) {
    const role = roleOf(key);
    const group = usedBy(Object.keys(SPECS).filter((k) => roleOf(k) === role), slot, kind);
    // Plenty of this spec have the slot filled and leave it bare
    if (sum(group) < FEW || (kind === "armor" || kind === "shoot")) return null;
    [u, pooled] = [group, true];
  }
  const anyone = usedBy(Object.keys(SPECS), slot, kind);
  const seen = (e: Enchant) => !e.off && (anyone.uses.get(e) ?? 0) >= SOME;
  const ranked = [...u.uses].sort((a, b) => b[1] - a[1]);
  let best = ranked[0][0];
  const total = sum(u);
  // A dearer version hardly anyone has isn't a sensible goal: it's listed as stronger instead
  for (;;) {
    const up = ranked.map((x) => x[0]).find((e) => !e.off && u.uses.get(e)! >= total * SHARE && beats(e, best));
    if (!up) break;
    best = up;
  }
  const others = ENCHANTS.filter((e) => e !== best && fits(e, slot, kind) && !e.off && ((u.uses.get(e) ?? 0) >= SOME || (seen(e) && (beats(best, e) || beats(e, best)))));
  others.sort((a, b) => (u.uses.get(b) ?? 0) - (u.uses.get(a) ?? 0));
  // Off hands mix shields, weapons and held items, so "worn" can't say how many go bare
  const optional = kind === "armor" || kind === "shoot" ? total < u.worn / 2 : false;
  return { best, uses: u.uses, sample: u.worn, optional, pooled, others };
}

export function statusOf(a: Advice, slot: string, kind: Kind, id: number): { status: EnchantStatus; now: Enchant | null } {
  if (!id) return { status: "missing", now: null };
  const now = ENCHANTS.find((e) => e.id === id && fits(e, slot, kind)) ?? null;
  if (!now) return { status: "good", now }; // an enchant the site doesn't know: no opinion
  if (now.id === a.best.id || beats(now, a.best)) return { status: "best", now };
  return { status: popular(a, now) && !beats(a.best, now) ? "good" : "weaker", now };
}
export function popular(a: Advice, e: Enchant): boolean {
  const total = [...a.uses.values()].reduce((x, y) => x + y, 0);
  return (a.uses.get(e) ?? 0) >= total * GOOD;
}

export const enchantId = (link: string | null | undefined) => Number(/item:\d+:(\d+)/.exec(link ?? "")?.[1] ?? 0);

// An enchant as lib/gearTotals.ts reads an item's lines
const STAT: Record<string, string> = {
  ITEM_MOD_STRENGTH_SHORT: "Strength", ITEM_MOD_AGILITY_SHORT: "Agility", ITEM_MOD_STAMINA_SHORT: "Stamina", ITEM_MOD_INTELLECT_SHORT: "Intellect", ITEM_MOD_SPIRIT_SHORT: "Spirit",
  RESISTANCE0_NAME: "Armor", ITEM_MOD_HEALTH_SHORT: "Health", ITEM_MOD_MANA_SHORT: "Mana",
  FIRE_RES: "Fire Resistance", FROST_RES: "Frost Resistance", NATURE_RES: "Nature Resistance", ARCANE_RES: "Arcane Resistance", SHADOW_RES: "Shadow Resistance",
};
const LINE: Record<string, (n: number) => string> = {
  ITEM_MOD_ATTACK_POWER_SHORT: (n) => `Equip: +${n} Attack Power.`,
  ITEM_MOD_SPELL_POWER_SHORT: (n) => `Equip: Increases damage and healing done by magical spells and effects by up to ${n}.`,
  ITEM_MOD_SPELL_DAMAGE_DONE_SHORT: (n) => `Equip: Increases damage done by magical spells and effects by up to ${n}.`,
  ITEM_MOD_SPELL_HEALING_DONE_SHORT: (n) => `Equip: Increases healing done by spells and effects by up to ${n}.`,
  ITEM_MOD_POWER_REGEN0_SHORT: (n) => `Equip: Restores ${n} mana per 5 sec.`,
  ITEM_MOD_DEFENSE_SKILL_RATING_SHORT: (n) => `Equip: Increased Defense +${n}.`,
  PCT_ITEM_MOD_DODGE_RATING_SHORT: (n) => `Equip: Increases your chance to dodge an attack by ${n}%.`,
  PCT_ITEM_MOD_CRIT_RATING_SHORT: (n) => `Equip: Improves your chance to get a critical strike by ${n}%.`,
  PCT_ITEM_MOD_SPELL_CRIT_RATING_SHORT: (n) => `Equip: Improves your chance to get a critical strike with spells by ${n}%.`,
};
export function enchantAsItem(e: Enchant, slot: string) {
  const stats: { type: string; value: number }[] = [];
  const lines: string[] = [];
  let armor = 0;
  let known = Object.keys(e.stats).length > 0;
  for (const [k, n] of Object.entries(e.stats)) {
    if (STAT[k] === "Armor") armor = n;
    else if (STAT[k]) stats.push({ type: STAT[k], value: n });
    else if (LINE[k]) lines.push(LINE[k](n));
    else known = false;
  }
  return { name: `${slot} enchant, ${e.name}`, label: e.label, armor, stats, spell_lines: known ? lines : [e.text] };
}
export type EnchantItem = ReturnType<typeof enchantAsItem>;
