// Profile cosmetics (2026-12-24): a title, a frame and a name colour, each
// unlocked by something the site has recorded. Saved choices use the keys,
// so never rename one. Shared by the server and the pages.

import type { GearScore } from "./gearScore";
import type { AchievementTier, TieredAchievementKind } from "./achievements";

export type Need =
  | { by: "badge"; kind: "level_10" | "level_20" | "level_30" | "max_level" | "maxed_profession" | "founding_member" | "legendary_item" | "top_pvp_rank" | "gravity_challenged" | "standing_in_fire" | "cant_swim" | "identity_crisis" | "quitter" }
  | { by: "crafts"; n: number } // professions at 300 on one character
  | { by: "profession"; profession: string; n: number }
  | { by: "tier"; kind: TieredAchievementKind; tier: AchievementTier }
  | { by: "sixties"; n: number } // characters at 60
  | { by: "raid"; n: number } // different raid bosses
  | { by: "parse"; n: number }
  | { by: "lucky"; n: number } // won a drop with this % chance or less
  | { by: "mvp" }
  | { by: "champion" };

export type LookPart = "title" | "frame" | "color";
export type LookOption = { key: string; name: string; group?: string; need: Need }; // group: the filter in the frame picker

export const LOOKS: Record<LookPart, LookOption[]> = {
  title: [
    { key: "founder", name: "of the Old Guard", need: { by: "badge", kind: "founding_member" } },
    // Within reach of a new character (2026-12-24)
    { key: "adventurer", name: "the Adventurer", need: { by: "badge", kind: "level_10" } },
    { key: "wayfarer", name: "the Wayfarer", need: { by: "badge", kind: "level_20" } },
    { key: "alchemist", name: "the Alchemist", need: { by: "profession", profession: "Alchemy", n: 150 } },
    { key: "blacksmith", name: "the Blacksmith", need: { by: "profession", profession: "Blacksmithing", n: 150 } },
    { key: "enchanter", name: "the Enchanter", need: { by: "profession", profession: "Enchanting", n: 150 } },
    { key: "engineer", name: "the Engineer", need: { by: "profession", profession: "Engineering", n: 150 } },
    { key: "leatherworker", name: "the Leatherworker", need: { by: "profession", profession: "Leatherworking", n: 150 } },
    { key: "tailor", name: "the Tailor", need: { by: "profession", profession: "Tailoring", n: 150 } },
    { key: "herbalist", name: "the Herbalist", need: { by: "profession", profession: "Herbalism", n: 150 } },
    { key: "miner", name: "the Miner", need: { by: "profession", profession: "Mining", n: 150 } },
    { key: "skinner", name: "the Skinner", need: { by: "profession", profession: "Skinning", n: 150 } },
    { key: "cook", name: "the Cook", need: { by: "profession", profession: "Cooking", n: 150 } },
    { key: "medic", name: "the Medic", need: { by: "profession", profession: "First Aid", n: 150 } },
    { key: "veteran", name: "the Seasoned", need: { by: "badge", kind: "max_level" } },
    { key: "artisan", name: "the Master Craftsman", need: { by: "badge", kind: "maxed_profession" } },
    { key: "renaissance", name: "the Renaissance Man", need: { by: "crafts", n: 5 } },
    { key: "coinmaster", name: "the Coinmaster", need: { by: "tier", kind: "gold", tier: "Gold" } },
    { key: "merchant", name: "the Merchant Prince", need: { by: "tier", kind: "auction_gold", tier: "Gold" } },
    { key: "undercutter", name: "the Undercutter", need: { by: "tier", kind: "auctions_posted", tier: "Gold" } },
    { key: "goblin", name: "the Auction Goblin", need: { by: "tier", kind: "auctions_posted", tier: "Platinum" } },
    { key: "angler", name: "the Salty Angler", need: { by: "tier", kind: "fish_caught", tier: "Silver" } },
    { key: "masterangler", name: "the Master Angler", need: { by: "tier", kind: "fish_caught", tier: "Platinum" } },
    { key: "quester", name: "the Loremaster", need: { by: "tier", kind: "quests_completed", tier: "Gold" } },
    { key: "warmonger", name: "the Warmonger", need: { by: "tier", kind: "honorable_kills", tier: "Gold" } },
    { key: "bloodstained", name: "the Bloodstained", need: { by: "tier", kind: "honorable_kills", tier: "Platinum" } },
    { key: "executioner", name: "the Executioner", need: { by: "tier", kind: "killing_blows", tier: "Gold" } },
    { key: "hunter", name: "the Monster Hunter", need: { by: "tier", kind: "creatures_killed", tier: "Gold" } },
    { key: "butcher", name: "the Butcher", need: { by: "tier", kind: "creatures_killed", tier: "Platinum" } },
    { key: "unrelenting", name: "the Unrelenting", need: { by: "tier", kind: "dungeons_entered", tier: "Gold" } },
    { key: "conqueror", name: "the Conqueror", need: { by: "tier", kind: "raids_entered", tier: "Gold" } },
    { key: "slayer", name: "the Boss Slayer", need: { by: "tier", kind: "boss_kills", tier: "Gold" } },
    { key: "kingslayer", name: "the Kingslayer", need: { by: "tier", kind: "boss_kills", tier: "Platinum" } },
    { key: "virtuoso", name: "the Virtuoso", need: { by: "parse", n: 95 } },
    { key: "peerless", name: "the Peerless", need: { by: "parse", n: 99 } },
    { key: "flawless", name: "the Flawless", need: { by: "parse", n: 100 } },
    { key: "lucky", name: "the Fortunate", need: { by: "lucky", n: 2 } },
    { key: "epic", name: "the Collector", need: { by: "tier", kind: "epic_gear", tier: "Platinum" } },
    { key: "esteemed", name: "the Esteemed", need: { by: "tier", kind: "exalted_factions", tier: "Gold" } },
    { key: "champion", name: "the Weekly Champion", need: { by: "champion" } },
    { key: "mvp", name: "Most Valuable Player", need: { by: "mvp" } },
    { key: "altoholic", name: "of No Fixed Main", need: { by: "sixties", n: 3 } },
    { key: "unemployed", name: "Professionally Unemployed", need: { by: "sixties", n: 5 } },
    { key: "floor", name: "the Floor Inspector", need: { by: "badge", kind: "gravity_challenged" } },
    { key: "fireproof", name: "the Fireproof", need: { by: "badge", kind: "standing_in_fire" } },
    { key: "landlubber", name: "the Landlubber", need: { by: "badge", kind: "cant_swim" } },
    { key: "indecisive", name: "the Indecisive", need: { by: "badge", kind: "identity_crisis" } },
    { key: "quitter", name: "the Quitter", need: { by: "badge", kind: "quitter" } },
    { key: "lootgoblin", name: "the Loot Goblin", need: { by: "tier", kind: "loot_rolls", tier: "Platinum" } },
    { key: "online", name: "the Chronically Online", need: { by: "tier", kind: "addicted", tier: "Platinum" } },
  ],
  frame: [
    { key: "wealth", name: "Gilded Fortune", group: "Gold & trade", need: { by: "tier", kind: "gold", tier: "Gold" } },
    { key: "tide", name: "Angler's Crest", group: "Fishing", need: { by: "tier", kind: "fish_caught", tier: "Gold" } },
    { key: "blood", name: "Bloodforged", group: "PvP", need: { by: "tier", kind: "honorable_kills", tier: "Silver" } },
    { key: "raid", name: "Dragonscale", group: "Raids & dungeons", need: { by: "tier", kind: "raids_entered", tier: "Silver" } },
    { key: "loot", name: "Treasurebound", group: "Loot", need: { by: "tier", kind: "epic_gear", tier: "Platinum" } },
    { key: "parse99", name: "Peerless", group: "Parses", need: { by: "parse", n: 99 } },
    { key: "slain", name: "Beastbane", group: "Combat", need: { by: "tier", kind: "creatures_killed", tier: "Gold" } },
    { key: "alts3", name: "Veteran's Laurel", group: "Characters", need: { by: "sixties", n: 3 } },
    { key: "blacksmithing", name: "Hammer and Steel", group: "Professions", need: { by: "profession", profession: "Blacksmithing", n: 300 } },
    { key: "mining", name: "Veinbreaker", group: "Professions", need: { by: "profession", profession: "Mining", n: 300 } },
    { key: "herbalism", name: "Master Herbalist", group: "Professions", need: { by: "profession", profession: "Herbalism", n: 300 } },
    { key: "alchemy", name: "Master Alchemist", group: "Professions", need: { by: "profession", profession: "Alchemy", n: 300 } },
    { key: "enchanting", name: "Master Enchanter", group: "Professions", need: { by: "profession", profession: "Enchanting", n: 300 } },
    { key: "engineering", name: "Master Engineer", group: "Professions", need: { by: "profession", profession: "Engineering", n: 300 } },
    { key: "tailoring", name: "Master Tailor", group: "Professions", need: { by: "profession", profession: "Tailoring", n: 300 } },
    { key: "leatherworking", name: "Master Leatherworker", group: "Professions", need: { by: "profession", profession: "Leatherworking", n: 300 } },
    { key: "skinning", name: "Master Skinner", group: "Professions", need: { by: "profession", profession: "Skinning", n: 300 } },
    { key: "first-aid", name: "Master Medic", group: "Professions", need: { by: "profession", profession: "First Aid", n: 300 } },
    { key: "cooking", name: "Master Cook", group: "Professions", need: { by: "profession", profession: "Cooking", n: 300 } },
    { key: "fishing", name: "Master Fisher", group: "Fishing", need: { by: "profession", profession: "Fishing", n: 300 } },
    { key: "recipes", name: "Recipe Collector", group: "Professions", need: { by: "tier", kind: "recipes", tier: "Gold" } },
    { key: "auction", name: "Auctioneer", group: "Gold & trade", need: { by: "tier", kind: "auctions_posted", tier: "Silver" } },
    { key: "trader", name: "Auction Tycoon", group: "Gold & trade", need: { by: "tier", kind: "auction_gold", tier: "Gold" } },
    { key: "roll", name: "Need or Greed", group: "Loot", need: { by: "tier", kind: "loot_rolls", tier: "Gold" } },
    { key: "founder", name: "Founding Member", group: "Community", need: { by: "badge", kind: "founding_member" } },
    { key: "steel", name: "Level 60", group: "Characters", need: { by: "badge", kind: "max_level" } },
    { key: "crown", name: "Victor's Crown", group: "Community", need: { by: "mvp" } },
    { key: "duel", name: "Duelist", group: "PvP", need: { by: "tier", kind: "duels_won", tier: "Silver" } },
    { key: "bg", name: "Battleground Veteran", group: "PvP", need: { by: "tier", kind: "bg_wins", tier: "Gold" } },
    { key: "rank", name: "Rank 14", group: "PvP", need: { by: "badge", kind: "top_pvp_rank" } },
    { key: "damage", name: "Heavy Hitter", group: "Combat", need: { by: "tier", kind: "damage_done", tier: "Gold" } },
    { key: "healing", name: "Lifesaver", group: "Combat", need: { by: "tier", kind: "healing_done", tier: "Gold" } },
    { key: "blows", name: "Executioner", group: "Combat", need: { by: "tier", kind: "killing_blows", tier: "Silver" } },
    { key: "dungeon", name: "Dungeon Delver", group: "Raids & dungeons", need: { by: "tier", kind: "dungeons_entered", tier: "Silver" } },
    { key: "boss", name: "Boss Hunter", group: "Raids & dungeons", need: { by: "tier", kind: "boss_kills", tier: "Gold" } },
    { key: "ember", name: "Raid Vanguard", group: "Raids & dungeons", need: { by: "raid", n: 5 } },
    { key: "grove", name: "Quest Master", group: "Adventure", need: { by: "tier", kind: "quests_completed", tier: "Platinum" } },
    { key: "travel", name: "Seasoned Traveller", group: "Adventure", need: { by: "tier", kind: "travel", tier: "Gold" } },
    { key: "mounts", name: "Stablemaster", group: "Adventure", need: { by: "tier", kind: "mounts_owned", tier: "Gold" } },
    { key: "pets", name: "Pet Collector", group: "Adventure", need: { by: "tier", kind: "pets_owned", tier: "Gold" } },
    { key: "rep", name: "Exalted Diplomat", group: "Adventure", need: { by: "tier", kind: "exalted_factions", tier: "Gold" } },
    { key: "social", name: "Social Butterfly", group: "Community", need: { by: "tier", kind: "social", tier: "Gold" } },
    { key: "consume", name: "Well Supplied", group: "Adventure", need: { by: "tier", kind: "consumables", tier: "Gold" } },
    { key: "playtime", name: "Time Served", group: "Adventure", need: { by: "tier", kind: "addicted", tier: "Gold" } },
    { key: "food", name: "Cookbook Collector", group: "Professions", need: { by: "tier", kind: "master_chef", tier: "Gold" } },
    { key: "lucky", name: "Lucky Drop", group: "Loot", need: { by: "lucky", n: 2 } },
    { key: "legend", name: "Legendary Find", group: "Loot", need: { by: "badge", kind: "legendary_item" } },
    { key: "artisan", name: "Master Artisan", group: "Professions", need: { by: "badge", kind: "maxed_profession" } },
    { key: "champion", name: "Weekly Champion", group: "Community", need: { by: "champion" } },
    { key: "parse95", name: "Sunfire", group: "Parses", need: { by: "parse", n: 95 } },
    { key: "void", name: "Amethyst", group: "Parses", need: { by: "parse", n: 75 } },
    { key: "copper", name: "Copper Band", group: "Characters", need: { by: "badge", kind: "level_10" } },
    { key: "iron", name: "Iron Band", group: "Characters", need: { by: "badge", kind: "level_20" } },
    { key: "bronze", name: "Level 30", group: "Characters", need: { by: "badge", kind: "level_30" } },
    { key: "alts2", name: "Second Sixty", group: "Characters", need: { by: "sixties", n: 2 } },
    { key: "alts5", name: "Five at Sixty", group: "Characters", need: { by: "sixties", n: 5 } },
  ],
  color: [
    { key: "green", name: "Uncommon green", need: { by: "badge", kind: "level_30" } },
    { key: "blue", name: "Rare blue", need: { by: "badge", kind: "max_level" } },
    { key: "red", name: "Horde red", need: { by: "tier", kind: "honorable_kills", tier: "Gold" } },
    { key: "teal", name: "Deep sea", need: { by: "tier", kind: "fish_caught", tier: "Silver" } },
    { key: "purple", name: "Epic purple", need: { by: "tier", kind: "epic_gear", tier: "Gold" } },
    { key: "fire", name: "Molten", need: { by: "raid", n: 10 } },
    { key: "orange", name: "Legendary orange", need: { by: "parse", n: 95 } },
    { key: "gold", name: "Champion's gold", need: { by: "champion" } },
  ],
};

export type Look = { title: string | null; frame: string | null; color: string | null; front?: true }; // front: title before the name
export const PLAIN: Look = { title: null, frame: null, color: null };
export const PARTS: LookPart[] = ["title", "frame", "color"];
// Everyone's, for the pages: looks by account, chars by character. Each
// character earns and wears its own (2026-12-24, "a fishing title only a
// character that has fished alot").
// gear: each character's GearScore.
// mvp: accounts that were MVP of the week just gone, with their main characters.
export type AllLooks = { looks: Record<string, Look>; chars: Record<string, Look>; mvp?: string[]; gear?: Record<string, GearScore> };
// An account (its name and picture) or one character. pic: whose portrait.
export type Wearer = { id: string; kind: "account" | "character"; name: string; pic: { id: string; cls: string } | null; look: Look; open: Record<LookPart, string[]>; how: Record<LookPart, Record<string, string>> };
// at: when the unlocks were checked. The account comes first.
export type MyLooks = { at: number; me: string; wearers: Wearer[] };

// Titles belong to characters; the account has a name colour and a frame for
// its own picture. Characters' names are in their class colour already.
export const partsFor = (kind: Wearer["kind"]): LookPart[] => (kind === "account" ? ["color", "frame"] : ["title", "frame"]);
// The MVP has a badge instead of a title (2026-12-24)
export const optionsFor = (kind: Wearer["kind"], p: LookPart) => (partsFor(kind).includes(p) ? LOOKS[p].filter((o) => o.key !== "mvp") : []);
export const wears = (l: Look) => PARTS.some((p) => l[p]);

// "the Peerless" can also go in front, as "Peerless Name"
export const canLead = (key: string | null | undefined) => !!titleName(key)?.startsWith("the ");
export function titleParts(look: Look | null | undefined): { before: string; after: string } {
  const t = titleName(look?.title);
  if (!t) return { before: "", after: "" };
  if (look?.front && t.startsWith("the ")) return { before: `${t.slice(4)} `, after: "" };
  return { before: "", after: /^(the|of) /.test(t) ? ` ${t}` : `, ${t}` };
}
export const titleName = (key: string | null | undefined) => LOOKS.title.find((o) => o.key === key)?.name ?? null;
// Keeps only real options
export function cleanLook(x: unknown): Look | null {
  if (!x || typeof x !== "object") return null;
  const out: Look = { ...PLAIN };
  for (const p of PARTS) {
    const v = (x as Record<string, unknown>)[p];
    if (v === null || v === undefined) continue;
    if (!LOOKS[p].some((o) => o.key === v)) return null;
    out[p] = v as string;
  }
  if ((x as { front?: unknown }).front === true && canLead(out.title)) out.front = true;
  return out;
}
