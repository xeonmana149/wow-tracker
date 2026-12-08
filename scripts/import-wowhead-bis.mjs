// Wowhead's WoW Forever pre-raid BiS sets (2026-12-08, "make a pre-built bis
// from wowhead ret paladin for wow forever") -> lib/data/wowhead-bis.json.
//
// Wowhead blocks scripted page fetches, so the lists below were read by hand
// from the guide (its slot ranking tables, and the items of its "Open in Gear
// Planner" sets) and are kept here. This script only adds each item's icon
// from Wowhead's Forever tooltip data. To add a spec: copy its guide's tables
// into SPECS, then run `node scripts/import-wowhead-bis.mjs`.

import { writeFileSync } from "node:fs";

// Each slot's table in the guide's order: [rank, id, name] (an item with an
// Alliance and a Horde version is two rows with the same rank)
const RET_TABLES = {
  Head: [["BiS", 12640, "Lionheart Helm"], ["Near BiS", 250599, "Stalwart Helm"], ["Great - Set", 226976, "Soulforge Greathelm"], ["Great", 252605, "Black Dragonscale Helm"], ["Great - Hit", 13404, "Mask of the Unforgiven"], ["Great", 252604, "Blue Dragonscale Helm"], ["Great - Hit", 284086, "Scarlet Executioner's Guise"], ["Great - Hit", 22411, "Helm of the Executioner"], ["Good", 12587, "Eye of Rend"], ["Good", 279253, "Outlaw's Collar"], ["Good", 22267, "Spellweaver's Turban"]],
  Neck: [["BiS", 22403, "Nacreous Shell Necklace"], ["Near BiS", 15411, "Mark of Fordring"], ["Near BiS", 19491, "Amulet of the Darkmoon"], ["Great - Hit", 22150, "Beads of Ogre Might"], ["Great", 14558, "Lady Maye's Pendant"], ["Great", 12929, "Emberfury Talisman"], ["Good", 18317, "Tempest Talisman"], ["Good", 23125, "Chains of the Lich"], ["Good - Hit", 12103, "Star of Mystaria"]],
  Shoulders: [["BiS - Set", 226969, "Soulforge Spaulders"], ["Great", 20184, "Defiler's Lamellar Spaulders"], ["Great", 20058, "Highlander's Lamellar Spaulders"], ["Great", 271955, "Theramore Pauldrons"], ["Great", 272106, "Darkspear Epaulets"], ["Great - Hit", 12927, "Truestrike Shoulders"], ["Great", 16729, "Lightforge Spaulders"], ["Great - Hit", 12082, "Wyrmhide Spaulders"], ["Great - Hit", 275737, "Hermit's Pauldron"], ["Good", 13374, "Soulstealer Mantle"], ["Good", 14503, "Death's Clutch"], ["Good", 277117, "Savage Gladiator Shoulders"], ["Good", 287022, "Spaulders of Containment"], ["Good", 19050, "Mantle of the Timbermaw"]],
  Back: [["BiS", 272411, "Arcanoweave Cloak"], ["Near BiS", 272414, "Howler's Furs"], ["Great", 272415, "Stalwart Cloak"], ["Great", 18496, "Heliotrope Cloak"], ["Great", 284866, "Windserpent Scaled Cloak"], ["Great", 13340, "Cape of the Black Baron"], ["Good", 286994, "Tattered Kirin Tor Cloak"], ["Good", 18734, "Pale Moon Cloak"], ["Good", 22337, "Shroud of Domination"], ["Good", 20068, "Deathguard's Cloak"], ["Good", 20073, "Cloak of the Honor Guard"]],
  Chest: [["BiS", 252484, "Timbermaw Tunic"], ["BiS - Set", 226973, "Soulforge Breastplate"], ["Near BiS", 252483, "Dawn Armor"], ["Great - Hit", 280057, "Robes of Dark Summons"], ["Great - Hit", 280084, "Furbolg Rib Protector"], ["Great", 11726, "Savage Gladiator Chain"], ["Great", 18530, "Ogre Forged Hauberk"], ["Great", 13944, "Tombstone Breastplate"], ["Good", 282027, "Scales of the Devourer"], ["Good", 13168, "Plate of the Shaman King"]],
  Wrists: [["BiS - Set", 226970, "Soulforge Bracers"], ["Great", 19578, "Berserker Bracers"], ["Great", 19587, "Forest Stalker's Bracers"], ["Great", 19595, "Dryad's Wrist Bindings"], ["Great", 13400, "Vambraces of the Sadist"], ["Great - Hit", 280061, "Spike Crested Bracers"], ["Good - Hit", 280010, "Gargantuan Wristguards"], ["Good - Hit", 12966, "Blackmist Armguards"], ["Good - Hit", 12936, "Battleborn Armbraces"], ["Good - Hit", 13211, "Slashclaw Bracers"]],
  Hands: [["BiS - Set", 226975, "Soulforge Gauntlets"], ["Near BiS", 271940, "Theramore Gauntlets"], ["Near BiS", 280028, "Heartflame Gauntlets"], ["Great", 18367, "Gordok's Gauntlets"], ["Great - Hit", 12632, "Storm Gauntlets"], ["Great", 14615, "Bloodmail Gauntlets"], ["Good", 15063, "Devilsaur Gauntlets"], ["Good - Hit", 21278, "Stormshroud Gloves"], ["Good - Hit", 18722, "Death Grips"]],
  Waist: [["BiS - Set", 226971, "Soulforge Belt"], ["Near BiS", 18405, "Belt of the Archmage"], ["Near BiS", 272404, "Vindicator's Belt"], ["Great", 20042, "Highlander's Lamellar Girdle"], ["Great", 20177, "Defiler's Lamellar Girdle"], ["Great", 19044, "Might of the Timbermaw"], ["Great", 13959, "Omokk's Girth Restrainer"], ["Great", 18393, "Warpwood Binding"], ["Good", 287032, "Den Champion's Binding"], ["Good - Hit", 22232, "Marksman's Girdle"], ["Good", 16723, "Lightforge Belt"], ["Good - Hit", 13142, "Brigam Girdle"]],
  Legs: [["BiS", 252606, "Pristine Scorpid Leggings"], ["Near BiS", 252486, "Ironfeather Leggings"], ["Near BiS", 22753, "Sentinel's Lamellar Legguards"], ["Great", 22651, "Outrider's Plate Legguards"], ["Great", 13498, "Handcrafted Mastersmith Leggings"], ["Great", 14554, "Cloudkeeper Legplates"], ["Good", 15065, "Warbear Woolies"], ["Good - Set", 15062, "Devilsaur Leggings"], ["Okay", 12963, "Blademaster Leggings"], ["Okay", 18736, "Plaguehound Leggings"]],
  Feet: [["BiS", 226974, "Soulforge Warboots"], ["Near BiS", 287033, "Furbolg Berserker's Boots"], ["Great - Hit", 14616, "Bloodmail Boots"], ["Great", 20049, "Highlander's Lamellar Greaves"], ["Great", 20181, "Defiler's Lamellar Greaves"], ["Great - Hit", 13967, "Windreaver Greaves"], ["Good", 18692, "Death Knight Sabatons"], ["Good", 260185, "Hippogryph Hide Boots"], ["Good - Hit", 22231, "Kayser's Boots of Precision"]],
  Ring: [["BiS - Hit", 19325, "Don Julio's Band"], ["BiS - Hit", 272406, "Channeler's Ring"], ["Great", 20682, "Elemental Focus Band"], ["Great - Hit", 22339, "Rune Band of Wizardry"], ["Great", 22433, "Don Mauricio's Band of Domination"], ["Great - Hit", 272408, "Cutthroat's Signet"], ["Good - Hit", 17713, "Blackstone Ring"], ["Good - Hit", 18500, "Tarnished Elven Ring"], ["Good", 12548, "Magni's Will"]],
  Trinket: [["BiS", 22321, "Heart of Wyrmthalak"], ["BiS", 13965, "Blackhand's Breadth"], ["BiS", 272437, "Adaptive Combat Assistant"], ["BiS", 19289, "Darkmoon Card: Maelstrom"], ["BiS", 11815, "Hand of Justice"], ["Great", 260205, "Highborne Research Tablet"], ["Good", 13213, "Smolderweb's Eye"], ["Okay", 19120, "Rune of the Guard Captain"], ["Okay", 270225, "Jewel of the Guard Captain"]],
  "Main Hand": [["BiS", 647, "Destiny"], ["BiS - Type", 9418, "Stoneslayer"], ["Near BiS", 12592, "Blackblade of Shahram"], ["Great", 13285, "The Blackrock Slicer"], ["Great", 12583, "Blackhand Doomsaw"], ["Great", 13348, "Demonshear"], ["Great", 13393, "Malown's Slam"], ["Great", 2915, "Taran Icebreaker"], ["Great", 19323, "The Unstoppable Force"], ["Great - Hit", 280056, "Flameslash Crescent"], ["Good", 1263, "Brain Hacker"], ["Good", 12790, "Arcanite Champion"], ["Good", 12784, "Arcanite Reaper"], ["Good", 12796, "Hammer of the Titans"], ["Good", 250617, "Stormcarver"], ["Optional", 9449, "Manual Crowd Pummeler"]],
  "Ranged / Relic": [["BiS", 23203, "Libram of Fervor"], ["Great", 272435, "Libram of Law"]],
};

// The guide's two "Open in Gear Planner" sets: the item picked for each slot
const RET_SHARED = { Head: 12640, Neck: 15411, Shoulders: 226969, Back: 272411, Wrists: 226970, Hands: 226975, Waist: 226971, Legs: 252606, "Ring 1": 19325, "Ring 2": 272406, "Trinket 1": 13965, "Trinket 2": 22321, "Main Hand": 647, "Ranged / Relic": 23203 };

const RET_URL = "https://www.wowhead.com/forever/guide/classes/paladin/retribution/bis-gear";
const SPECS = {
  "retribution-paladin-6set": {
    cls: "Paladin",
    name: "Retribution (6-set Soulforge)",
    url: RET_URL,
    tables: RET_TABLES,
    picks: { ...RET_SHARED, Chest: 226973, Feet: 226974 },
  },
  "retribution-paladin-4set": {
    cls: "Paladin",
    name: "Retribution (4-set Soulforge)",
    url: RET_URL,
    tables: RET_TABLES,
    // Skips Part 4 of the Soulforge chain (helm and chest)
    picks: { ...RET_SHARED, Chest: 252484, Feet: 287033 },
  },
};

const tableFor = (slot) => slot.replace(/ [12]$/, "");

async function icon(id) {
  try {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`);
    if (!res.ok) return null;
    const j = await res.json();
    return typeof j.icon === "string" && /^[a-z0-9_]+$/i.test(j.icon) ? j.icon.toLowerCase() : null;
  } catch {
    return null;
  }
}

const ids = new Set(Object.values(SPECS).flatMap((s) => Object.values(s.tables).flat().map((r) => r[1])));
const icons = {};
const list = [...ids];
for (let i = 0; i < list.length; i += 12) {
  const batch = list.slice(i, i + 12);
  const got = await Promise.all(batch.map(icon));
  batch.forEach((id, k) => (icons[id] = got[k]));
}

const out = { source: "Wowhead", fetched: new Date().toISOString().slice(0, 10), sets: {} };
for (const [key, spec] of Object.entries(SPECS)) {
  const slots = Object.entries(spec.picks).map(([slot, pickId]) => {
    const rows = spec.tables[tableFor(slot)] ?? [];
    const item = ([rank, id, name]) => ({ id, name, icon: icons[id] ?? null, note: rank });
    const pick = rows.find((r) => r[1] === pickId);
    if (!pick) throw new Error(`${key} ${slot}: ${pickId} isn't in its table`);
    // The other ring or trinket of the set isn't an alternative for this slot
    const taken = new Set(Object.entries(spec.picks).filter(([s]) => s !== slot && tableFor(s) === tableFor(slot)).map(([, id]) => id));
    return { slot, pick: item(pick), alts: rows.filter((r) => r[1] !== pickId && !taken.has(r[1])).map(item) };
  });
  // In the gear card's order (GEAR_SLOTS, lib/bisSlots.ts)
  const ORDER = ["Head", "Neck", "Shoulders", "Back", "Chest", "Wrists", "Hands", "Waist", "Legs", "Feet", "Ring 1", "Ring 2", "Trinket 1", "Trinket 2", "Main Hand", "Off Hand", "Ranged / Relic"];
  slots.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
  out.sets[key] = { cls: spec.cls, name: spec.name, url: spec.url, slots };
}

writeFileSync(new URL("../lib/data/wowhead-bis.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
const missing = list.filter((id) => !icons[id]);
console.log(`${Object.keys(out.sets).length} sets, ${list.length} items, ${missing.length} without an icon${missing.length ? ": " + missing.join(", ") : ""}`);
