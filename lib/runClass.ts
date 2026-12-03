// Class and spec for run group members (2026-12-03, "can we get levels,
// classes and maybe spec?"). The combat log never says anyone's class, so
// it's worked out from the spells each player used: every class has
// spells only it casts, and active talents (Mortal Strike, Shadowform...)
// give away the spec. Newer tray uploads send every spell a player cast
// (`spells`); older runs only have the damage and healing spell lists,
// which still name the class but find the spec less often.
import druid from "./talent-data/druid.json";
import hunter from "./talent-data/hunter.json";
import mage from "./talent-data/mage.json";
import paladin from "./talent-data/paladin.json";
import priest from "./talent-data/priest.json";
import rogue from "./talent-data/rogue.json";
import shaman from "./talent-data/shaman.json";
import warlock from "./talent-data/warlock.json";
import warrior from "./talent-data/warrior.json";
import type { RunPlayer } from "./runs";

type TalentFile = { class: string; trees: { name: string; talents: { name: string; passive: boolean }[] }[] };

// Baseline spells only one class has (names as Forever's log writes them)
const BASELINE: Record<string, string[]> = {
  Warrior: [
    "Heroic Strike", "Battle Shout", "Charge", "Rend", "Thunder Clap", "Hamstring", "Bloodrage", "Overpower",
    "Demoralizing Shout", "Revenge", "Shield Block", "Sunder Armor", "Taunt", "Mocking Blow", "Execute",
    "Cleave", "Intercept", "Slam", "Whirlwind", "Berserker Rage", "Shield Bash", "Pummel", "Disarm",
    "Retaliation", "Recklessness", "Shield Wall", "Challenging Shout", "Intimidating Shout",
    "Battle Stance", "Defensive Stance", "Berserker Stance", "Deep Wounds",
  ],
  Paladin: [
    "Seal of Righteousness", "Seal of the Crusader", "Seal of Wisdom", "Seal of Light", "Seal of Justice",
    "Seal of Fury", "Judgement", "Judgement of Righteousness", "Judgement of the Crusader",
    "Judgement of Command", "Judgement of Fury", "Holy Light", "Flash of Light", "Holy Strike",
    "Consecration", "Exorcism", "Hammer of Justice", "Hammer of Wrath", "Lay on Hands", "Divine Protection",
    "Divine Shield", "Blessing of Might", "Blessing of Kings", "Blessing of Freedom", "Blessing of Protection",
    "Blessing of Salvation", "Blessing of Sanctuary", "Righteous Fury", "Devotion Aura", "Retribution Aura",
    "Concentration Aura", "Turn Undead", "Purify", "Cleanse", "Sanctified Judgement", "Echo of Righteousness",
    "Echo of Command", "Light's Fury", "Holy Wrath",
  ],
  Hunter: [
    "Auto Shot", "Hunter's Mark", "Serpent Sting", "Arcane Shot", "Concussive Shot", "Multi-Shot", "Volley",
    "Aimed Shot", "Raptor Strike", "Mongoose Bite", "Wing Clip", "Freezing Trap", "Frost Trap",
    "Immolation Trap", "Explosive Trap", "Aspect of the Hawk", "Aspect of the Monkey", "Aspect of the Cheetah",
    "Aspect of the Pack", "Feign Death", "Rapid Fire", "Mend Pet", "Viper Sting", "Scorpid Sting",
    "Distracting Shot", "Tranquilizing Shot", "Kill Command",
  ],
  Rogue: [
    "Sinister Strike", "Eviscerate", "Backstab", "Slice and Dice", "Stealth", "Ambush", "Garrote", "Rupture",
    "Cheap Shot", "Kidney Shot", "Gouge", "Sap", "Kick", "Sprint", "Evasion", "Vanish", "Feint", "Expose Armor",
    "Blind", "Instant Poison", "Instant Poison II", "Instant Poison III", "Deadly Poison", "Deadly Poison II",
    "Crippling Poison", "Wound Poison", "Mind-numbing Poison", "Shank", "Poised",
  ],
  Priest: [
    "Power Word: Shield", "Power Word: Fortitude", "Weakened Soul", "Renew", "Heal", "Lesser Heal",
    "Greater Heal", "Flash Heal", "Prayer of Healing", "Smite", "Holy Fire", "Shadow Word: Pain",
    "Mind Blast", "Psychic Scream", "Fade", "Inner Fire", "Divine Spirit", "Abolish Disease", "Cure Disease",
    "Dispel Magic", "Mind Control", "Shackle Undead", "Devouring Plague", "Spirit Tap", "Resurrection",
    "Prayer of Fortitude", "Shadow Protection", "Mana Burn",
  ],
  Shaman: [
    "Lightning Bolt", "Chain Lightning", "Earth Shock", "Flame Shock", "Frost Shock", "Healing Wave",
    "Lesser Healing Wave", "Chain Heal", "Lightning Shield", "Rockbiter Weapon", "Flametongue Weapon",
    "Frostbrand Weapon", "Windfury Weapon", "Windfury Attack", "Searing Totem", "Strength of Earth Totem",
    "Stoneskin Totem", "Healing Stream Totem", "Mana Spring Totem", "Grace of Air Totem", "Windfury Totem",
    "Magma Totem", "Fire Nova Totem", "Tremor Totem", "Grounding Totem", "Ghost Wolf", "Purge",
    "Ancestral Spirit", "Earthbind Totem",
  ],
  Mage: [
    "Fireball", "Frostbolt", "Arcane Missiles", "Arcane Explosion", "Fire Blast", "Frost Nova", "Blizzard",
    "Cone of Cold", "Flamestrike", "Scorch", "Polymorph", "Arcane Intellect", "Arcane Brilliance",
    "Frost Armor", "Ice Armor", "Mage Armor", "Mana Shield", "Blink", "Counterspell", "Evocation",
    "Conjure Water", "Conjure Food", "Remove Lesser Curse", "Fire Ward", "Frost Ward", "Dampen Magic",
    "Amplify Magic", "Chilled",
  ],
  Warlock: [
    "Shadow Bolt", "Immolate", "Corruption", "Curse of Agony", "Bane of Agony", "Curse of the Elements",
    "Curse of Recklessness", "Curse of Tongues", "Curse of Weakness", "Curse of Shadow", "Curse of Doom",
    "Life Tap", "Drain Life", "Drain Soul", "Drain Mana", "Hellfire", "Hellfire Effect", "Rain of Fire",
    "Searing Pain", "Soul Fire", "Fear", "Howl of Terror", "Death Coil", "Demon Skin", "Demon Armor",
    "Create Healthstone", "Create Soulstone", "Create Spellstone", "Create Firestone", "Health Funnel",
    "Shadow Ward", "Ritual of Summoning", "Banish", "Demonic Energies",
  ],
  Druid: [
    "Wrath", "Moonfire", "Starfire", "Hurricane", "Entangling Roots", "Nature's Grasp", "Thorns",
    "Mark of the Wild", "Gift of the Wild", "Healing Touch", "Regrowth", "Rejuvenation", "Tranquility",
    "Rebirth", "Remove Curse", "Abolish Poison", "Bear Form", "Dire Bear Form", "Cat Form", "Travel Form",
    "Aquatic Form", "Maul", "Swipe", "Growl", "Demoralizing Roar", "Enrage", "Bash", "Claw", "Rake", "Shred",
    "Rip", "Ferocious Bite", "Ravage", "Pounce", "Prowl", "Tiger's Fury", "Dash", "Faerie Fire",
    "Faerie Fire (Feral)", "Leader of the Pack", "Barkskin", "Innervate", "Hibernate",
  ],
};

// Extra spells that point at one spec, beyond the talent trees' own
const SPEC_EXTRA: Record<string, Record<string, string[]>> = {
  Paladin: { Protection: ["Seal of Fury", "Judgement of Fury", "Righteous Fury"] },
  Druid: { "Feral Combat": ["Bear Form", "Dire Bear Form", "Cat Form", "Maul", "Swipe", "Shred", "Rip", "Claw"] },
  Warrior: { Protection: ["Defensive Stance", "Shield Block", "Revenge", "Shield Wall"] },
};

const TALENTS = [druid, hunter, mage, paladin, priest, rogue, shaman, warlock, warrior] as TalentFile[];

const classOfSpell = new Map<string, string>();
const specOfSpell = new Map<string, { cls: string; spec: string; weight: number }>();
for (const [cls, list] of Object.entries(BASELINE)) for (const s of list) classOfSpell.set(s, cls);
for (const file of TALENTS) {
  for (const tree of file.trees) {
    for (const t of tree.talents) {
      if (t.passive) continue;
      classOfSpell.set(t.name, file.class);
      specOfSpell.set(t.name, { cls: file.class, spec: tree.name, weight: 2 });
    }
  }
}
for (const [cls, specs] of Object.entries(SPEC_EXTRA)) {
  for (const [spec, list] of Object.entries(specs)) {
    for (const s of list) if (!specOfSpell.has(s)) specOfSpell.set(s, { cls, spec, weight: 1 });
  }
}

// Talent tree names as people say them
const SPEC_LABEL: Record<string, string> = { "Feral Combat": "Feral", "Beast Mastery": "Beast Mastery" };

export type PlayerIdentity = { cls: string | null; spec: string | null; level: number | null };

// The spell names a player used in a run. Pet spells are written
// "Bite (Wolf)"; the pet's own name doesn't matter here.
function spellNames(p: RunPlayer): string[] {
  const names = new Set<string>(p.spells ?? []);
  for (const s of [...p.damageSpells, ...p.healingSpells]) names.add(s.pet ? s.name.replace(/ \([^()]*\)$/, "") : s.name);
  return [...names];
}

export function identify(p: RunPlayer): PlayerIdentity {
  const names = spellNames(p);
  const classVotes = new Map<string, number>();
  for (const n of names) {
    const c = classOfSpell.get(n);
    if (c) classVotes.set(c, (classVotes.get(c) ?? 0) + 1);
  }
  // The class with the most of its own spells; a tie means we can't tell
  // (paladin auras and judgements sometimes show on other people's lines)
  const ranked = [...classVotes.entries()].sort((a, b) => b[1] - a[1]);
  const cls = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;

  let spec: string | null = null;
  if (cls) {
    const specVotes = new Map<string, number>();
    for (const n of names) {
      const s = specOfSpell.get(n);
      if (s && s.cls === cls) specVotes.set(s.spec, (specVotes.get(s.spec) ?? 0) + s.weight);
    }
    const top = [...specVotes.entries()].sort((a, b) => b[1] - a[1]);
    if (top.length && (top.length === 1 || top[0][1] > top[1][1])) spec = SPEC_LABEL[top[0][0]] ?? top[0][0];
  }
  return { cls, spec, level: p.level && p.level > 0 ? p.level : null };
}
