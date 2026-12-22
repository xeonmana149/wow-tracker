// A run's dungeon, named by its map id (2026-12-05, "wtf is this dungeon":
// a Scholomance run, map 289, came in as "Western Plaguelands", and "make
// sure this doesnt happen again for any other dungeon"). The combat log's
// ZONE_CHANGE can carry the zone outside the instance as its name, but
// the map id is always the instance's own, and every wing or room of a
// dungeon shares it (The Hidden Wash and Regrowth Vestibule are both 3001,
// The Shaper's Terrace).
//
// Classic ids checked against warcraft.wiki.gg/wiki/InstanceID on
// 2026-12-05; names are the ones the Wowhead guides in foreverDungeons.ts
// use. Forever's own dungeons are from their stored runs.
// Keep in step with the tray's combatlog.js.
export const INSTANCE_BY_MAP: Record<number, string> = {
  33: "Shadowfang Keep",
  34: "The Stockade",
  36: "The Deadmines",
  43: "Wailing Caverns",
  47: "Razorfen Kraul",
  48: "Blackfathom Deeps",
  70: "Uldaman",
  90: "Gnomeregan",
  109: "The Temple of Atal'Hakkar",
  129: "Razorfen Downs",
  189: "Scarlet Monastery",
  209: "Zul'Farrak",
  229: "Blackrock Spire",
  230: "Blackrock Depths",
  249: "Onyxia's Lair",
  289: "Scholomance",
  309: "Zul'Gurub",
  329: "Stratholme",
  349: "Maraudon",
  389: "Ragefire Chasm",
  409: "Molten Core",
  429: "Dire Maul",
  469: "Blackwing Lair",
  509: "Ruins of Ahn'Qiraj",
  531: "Temple of Ahn'Qiraj",
  533: "Naxxramas",
  // WoW Forever
  2974: "Blackmaw Hold",
  2981: "Hyjal Summit",
  2994: "Alcaz Prison",
  3001: "The Shaper's Terrace",
  3039: "Krol'dok Stronghold",
  3052: "The Barrow Deeps",
};

// Open-world zones: never a dungeon's name. A run on a map id not listed
// above that comes in under one of these takes the name its other runs on
// that map have instead.
export const WORLD_ZONES = new Set(
  [
    "Alterac Mountains", "Arathi Highlands", "Ashenvale", "Azshara", "Badlands", "Blasted Lands",
    "Burning Steppes", "Darkshore", "Darnassus", "Deadwind Pass", "Desolace", "Dun Morogh", "Durotar",
    "Duskwood", "Dustwallow Marsh", "Eastern Plaguelands", "Elwynn Forest", "Felwood", "Feralas",
    "Hillsbrad Foothills", "Ironforge", "Loch Modan", "Moonglade", "Mulgore", "Orgrimmar",
    "Redridge Mountains", "Searing Gorge", "Silithus", "Silverpine Forest", "Stonetalon Mountains",
    "Stormwind City", "Stranglethorn Vale", "Swamp of Sorrows", "Tanaris", "Teldrassil", "The Barrens",
    "The Hinterlands", "Thousand Needles", "Thunder Bluff", "Tirisfal Glades", "Undercity", "Un'Goro Crater",
    "Western Plaguelands", "Westfall", "Wetlands", "Winterspring",
    // WoW Forever
    "Riverglades", "Mount Hyjal",
  ].map((z) => z.toLowerCase())
);
export const isWorldZone = (name: string) => WORLD_ZONES.has(name.trim().toLowerCase());
