// Gear sets: named outfits a character is putting together (2026-12-27, "a
// fishing set, a mining set, an aoe farming gearset, with specific enchants").
// Pure, shared by the page and the server. Only ids are saved; names, stats
// and sources are looked up when a set is shown (lib/gearSetStore.ts).

import { GEAR_SLOTS, sameKindSlots } from "./bisSlots";
import type { GearItem } from "./gearItem";
import type { TotalsItem } from "./gearTotals";
import type { TalentBonus } from "./buildStats";
import type { EnchantOption } from "./enchantTypes";

export const MAX_SETS = 40; // per character
export const MAX_ALTS = 4;
const MAX_FOCUS = 12;

export type SetSlot = {
  id: number | null; // null: part of the set, nothing chosen yet
  ench: number | null; // the enchant it should have
  alts: number[]; // items that would do as well
  have: boolean | null; // said by hand; null: go by the syncs
  done: boolean; // said by hand: the enchant is on
  lock: boolean;
  note: string;
};
export type Focus = { k: string; want: number | null }; // a gearTotals key, and how much of it to aim for
export type GearSet = {
  id: string;
  name: string;
  icon: string;
  about: string;
  slots: Record<string, SetSlot>;
  focus: Focus[];
  talents: string | null; // a TalentBuild's id
  eats: number[]; // consumables to use with it (lib/setConsumables.ts)
  pin: boolean;
  made: number;
  changed: number;
};
// A named talent build (lib/buildLink.ts's code), for any number of sets
export type TalentBuild = { id: string; name: string; code: string; made: number; changed: number };
export const MAX_BUILDS = 40; // per character
export type SetFile = { sets: Record<string, GearSet[]>; builds: Record<string, TalentBuild[]> }; // by character

export const NEW_SLOT: SetSlot = { id: null, ench: null, alts: [], have: null, done: false, lock: false, note: "" };
export const ICONS = ["⚔️", "🛡️", "🔥", "✨", "🏹", "🎣", "⛏️", "🌿", "🔪", "💨", "🩸", "🐉", "❄️", "💰", "🧪", "⭐"];

const whole = (n: unknown): number | null => (typeof n === "number" && Number.isInteger(n) && n > 0 && n < 1e8 ? n : null);
const text = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");

function cleanSlot(raw: unknown): SetSlot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = whole(r.id);
  const alts = Array.isArray(r.alts) ? [...new Set(r.alts.map(whole).filter((n): n is number => n !== null && n !== id))].slice(0, MAX_ALTS) : [];
  return { id, ench: whole(r.ench), alts, have: typeof r.have === "boolean" ? r.have : null, done: r.done === true, lock: r.lock === true, note: text(r.note, 200) };
}

const goodId = (s: unknown) => (typeof s === "string" && /^[\w-]{6,40}$/.test(s) ? s : null);
export function cleanBuild(raw: unknown): TalentBuild | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = goodId(r.id);
  const name = text(r.name, 60);
  const code = text(r.code, 400).toLowerCase();
  if (!id || !name || !/^[0-9a-z]+$/.test(code)) return null;
  const time = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  return { id, name, code, made: time(r.made), changed: time(r.changed) };
}

export function cleanSet(raw: unknown): GearSet | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 40);
  const name = text(r.name, 60);
  if (!/^[\w-]{6,40}$/.test(id) || !name) return null;
  const slots: GearSet["slots"] = {};
  const given = (r.slots && typeof r.slots === "object" ? r.slots : {}) as Record<string, unknown>;
  for (const s of GEAR_SLOTS) {
    const x = s in given ? cleanSlot(given[s]) : null;
    if (x) slots[s] = x;
  }
  const seen = new Set<string>();
  const focus = (Array.isArray(r.focus) ? r.focus : []).flatMap((f): Focus[] => {
    const k = text((f as Focus | null)?.k, 40);
    if (!k || seen.has(k)) return [];
    seen.add(k);
    const want = (f as Focus).want;
    return [{ k, want: typeof want === "number" && want > 0 && want < 1e6 ? Math.round(want * 10) / 10 : null }];
  }).slice(0, MAX_FOCUS);
  const eats = [...new Set((Array.isArray(r.eats) ? r.eats : []).map(whole).filter((n): n is number => n !== null))].slice(0, 12);
  const time = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  return { id, name, icon: ICONS.includes(r.icon as string) ? (r.icon as string) : ICONS[0], about: text(r.about, 600), slots, focus, talents: goodId(r.talents), eats, pin: r.pin === true, made: time(r.made), changed: time(r.changed) };
}

export function cleanSetFile(raw: unknown): SetFile {
  const out: SetFile = { sets: {}, builds: {} };
  const sets = (raw as SetFile | null)?.sets;
  if (sets && typeof sets === "object")
    for (const [character, list] of Object.entries(sets))
      if (Array.isArray(list)) out.sets[character] = list.map(cleanSet).filter((s): s is GearSet => s !== null).slice(0, MAX_SETS);
  const builds = (raw as SetFile | null)?.builds;
  if (builds && typeof builds === "object")
    for (const [character, list] of Object.entries(builds))
      if (Array.isArray(list)) out.builds[character] = list.map(cleanBuild).filter((b): b is TalentBuild => b !== null).slice(0, MAX_BUILDS);
  return out;
}

// ---------------------------------------------------------------------
// Starting points
// ---------------------------------------------------------------------

export type Preset = {
  key: string;
  name: string;
  icon: string;
  about: string; // what it does, shown when choosing
  from?: "worn" | "prebis" | "bis";
  slots: readonly string[];
  focus: string[];
  ench?: Record<string, number>; // enchants that suit it, by slot
  fill?: true; // starts with the best items for its first stat
};
const FIGHT = GEAR_SLOTS;
const TANK = ["Armor", "Stamina", "defense", "dodge", "parry", "block", "blockValue"];
// Stats that can be put first, by their gearTotals key
export const FOCUS: Record<string, string> = {
  Strength: "Strength", Agility: "Agility", Stamina: "Stamina", Intellect: "Intellect", Spirit: "Spirit", Armor: "Armor", Health: "Health", Mana: "Mana",
  hit: "Hit", crit: "Crit", ap: "Attack power", rangedAp: "Ranged attack power", expertise: "Less often dodged or parried", haste: "Attack and casting speed",
  spellHit: "Spell hit", spellCrit: "Spell crit", spellDamage: "Spell damage", healing: "Healing", spellPen: "Spell penetration", mp5: "Mana every 5 sec", hp5: "Health every 5 sec",
  defense: "Defense", dodge: "Dodge", parry: "Parry", block: "Block", blockValue: "Block value",
  "Fire Resistance": "Fire resistance", "Frost Resistance": "Frost resistance", "Nature Resistance": "Nature resistance", "Shadow Resistance": "Shadow resistance", "Arcane Resistance": "Arcane resistance",
  profFishing: "Fishing skill", profMining: "Mining skill", profHerbalism: "Herbalism skill", profSkinning: "Skinning skill", speed: "Movement speed", mountSpeed: "Mount speed",
};
export const PERCENT = new Set(["hit", "crit", "expertise", "haste", "spellHit", "spellCrit", "dodge", "parry", "block", "speed", "mountSpeed"]);

export const PRESETS: Preset[] = [
  { key: "worn", name: "What I'm wearing", icon: "⚔️", about: "Copies your gear and enchants from the last sync.", from: "worn", slots: [], focus: [] },
  { key: "prebis", name: "Pre-BiS copy", icon: "⚔️", about: "Copies your Pre-BiS list, to change as you like.", from: "prebis", slots: [], focus: [] },
  { key: "bis", name: "BiS copy", icon: "🔥", about: "Copies your BiS list, to change as you like.", from: "bis", slots: [], focus: [] },
  { key: "aoe", name: "AoE farming", icon: "🛡️", about: "Every slot, with armor, block and regeneration first.", slots: FIGHT, focus: ["Armor", "Stamina", "block", "blockValue", "hp5", "mp5"] },
  { key: "solo", name: "Solo farming", icon: "💰", about: "Every slot, with damage and staying alive first.", slots: FIGHT, focus: ["Stamina", "Armor", "crit", "ap", "hp5"] },
  { key: "dps", name: "Raid damage", icon: "⚔️", about: "Every slot, with hit, crit and power first.", slots: FIGHT, focus: ["hit", "crit", "ap", "spellHit", "spellCrit", "spellDamage"] },
  { key: "tank", name: "Tanking", icon: "🛡️", about: "Every slot, with defenses first.", slots: FIGHT, focus: TANK },
  { key: "heal", name: "Healing", icon: "✨", about: "Every slot, with healing and mana first.", slots: FIGHT, focus: ["healing", "mp5", "Intellect", "Spirit", "spellCrit"] },
  { key: "pvp", name: "PvP", icon: "🩸", about: "Every slot, with stamina and crit first.", slots: FIGHT, focus: ["Stamina", "crit", "spellCrit", "ap", "spellDamage", "spellPen"] },
  { key: "resist", name: "Resistance", icon: "🐉", about: "Every slot, with resistances first.", slots: FIGHT, focus: ["Fire Resistance", "Frost Resistance", "Nature Resistance", "Shadow Resistance", "Arcane Resistance", "Stamina"] },
  { key: "fishing", name: "Fishing", icon: "🎣", about: "Pole, hat, gloves and boots, with the fishing glove enchant.", slots: ["Head", "Hands", "Feet", "Main Hand"], focus: ["profFishing"], fill: true, ench: { Hands: 846 } },
  { key: "mining", name: "Mining", icon: "⛏️", about: "Helmet, cloak, gloves and pick, with the best mining enchant.", slots: ["Head", "Back", "Hands", "Main Hand"], focus: ["profMining"], fill: true, ench: { Hands: 906 } },
  { key: "herbs", name: "Herbalism", icon: "🌿", about: "Gloves with the best herbalism enchant.", slots: ["Hands"], focus: ["profHerbalism"], fill: true, ench: { Hands: 909 } },
  { key: "skinning", name: "Skinning", icon: "🔪", about: "Gloves and knife, with the best skinning enchant.", slots: ["Hands", "Main Hand"], focus: ["profSkinning"], fill: true, ench: { Hands: 8210 } },
  { key: "speed", name: "Moving fast", icon: "💨", about: "Boots, gloves and trinket for getting around.", slots: ["Hands", "Feet", "Trinket 1"], focus: ["speed", "mountSpeed"], ench: { Hands: 930, Feet: 911 } },
  { key: "blank", name: "Blank", icon: "⭐", about: "Nothing chosen. Add the slots you want.", slots: [], focus: [] },
];

// ---------------------------------------------------------------------
// What the character has
// ---------------------------------------------------------------------

// how: worn now · in the bags at the last sync · had before (it may be in the
// bank, or gone) · another of the account's characters has it to send over
export type Had = { how: "worn" | "bags" | "had" | "other"; seen: number | null; who?: string; ench: number | null }; // ench: 0 = none, null = not known
export type SetEnchant = { label: string; item: TotalsItem; option: EnchantOption };
// Talents worked out for the page
export type Talents = {
  code: string;
  trees: { name: string; points: number }[];
  main: string | null; // the tree with the most points
  icon: string | null;
  spent: number;
  bonus: TalentBonus;
};
export type BuildView = TalentBuild & Talents & {
  is: "live" | "other" | null; // the same as the spec they're in, or their other one
  diff: { tree: string; name: string; now: number; then: number }[]; // against the live talents
  old: boolean; // the game's talents have changed since: it can't be learned as saved
};
export type SetsView = {
  mine: boolean;
  character: { id: string; name: string; cls: string; level: number; faction: string | null };
  sets: GearSet[];
  items: Record<number, GearItem>;
  enchants: Record<string, SetEnchant>; // `${slot}|${enchant id}`
  worn: Record<string, { item: GearItem; ench: { id: number; label: string; item: TotalsItem } | null }>;
  have: Record<number, Had>;
  bags: number | null; // when bags were last looked at; null = never, on this version
  skills: Record<string, number>; // "Fishing" -> 300
  builds: BuildView[];
  live: Talents | null; // the talents they have now
  sheet: Record<string, number> | null; // the synced character sheet (character_stats)
};

export type ItemState = "worn" | "bags" | "had" | "said" | "alt" | "other" | "missing";
export type SlotState = { item: ItemState; got: boolean; use: number | null; who?: string; ench: "none" | "on" | "missing" | "unknown"; ready: boolean };

export function slotState(s: SetSlot, have: SetsView["have"]): SlotState {
  const enchant = (id: number | null, got: boolean): SlotState["ench"] => {
    if (!s.ench) return "none";
    if (s.done) return "on";
    const on = id && got ? have[id]?.ench : undefined;
    return on === s.ench ? "on" : got && (on === null || on === undefined) ? "unknown" : "missing";
  };
  const say = (item: ItemState, got: boolean, use: number | null, who?: string): SlotState => {
    const ench = enchant(use, got);
    return { item, got, use, who, ench, ready: got && (ench === "none" || ench === "on") };
  };
  if (!s.id) return say("missing", false, null);
  const near = (id: number) => { const h = have[id]?.how; return h === "worn" || h === "bags" || h === "had" ? h : null; };
  if (s.have === true) return say(near(s.id) ?? "said", true, s.id);
  if (s.have === null) {
    const h = near(s.id);
    if (h) return say(h, true, s.id);
  }
  const alt = s.alts.find((a) => near(a));
  if (alt) return say("alt", true, alt);
  if (s.have === null && have[s.id]?.how === "other") return say("other", false, s.id, have[s.id].who);
  return say("missing", false, s.id);
}

export type Progress = { gear: [number, number]; enchants: [number, number]; pct: number };
export function progressOf(set: GearSet, have: SetsView["have"]): Progress {
  const all = Object.values(set.slots).filter((s) => s.id).map((s) => slotState(s, have));
  const gear: [number, number] = [all.filter((s) => s.got).length, all.length];
  const wants = all.filter((s) => s.ench !== "none");
  const enchants: [number, number] = [wants.filter((s) => s.ench === "on").length, wants.length];
  const of = gear[1] + enchants[1];
  return { gear, enchants, pct: of ? Math.round((100 * (gear[0] + enchants[0])) / of) : 0 };
}

// Items by slot from a list that may name one ring slot twice
export function bySlots(items: { slot: string; id: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) {
    const at = [i.slot, ...sameKindSlots(i.slot)].find((s) => (GEAR_SLOTS as readonly string[]).includes(s) && !out.has(s));
    if (at) out.set(at, i.id);
  }
  return out;
}

// An item offered for a slot (/api/gear-sets/items)
export type SlotPick = { id: number; name: string; color: string; icon: string | null; level: number; req: number; type: string | null; gives: Record<string, number> };
