// Profile cosmetics (2026-12-24): a title, a frame and a name colour, each
// unlocked by something the site has recorded. Saved choices use the keys,
// so never rename one. Shared by the server and the pages.

import type { AchievementTier, TieredAchievementKind } from "./achievements";

export type Need =
  | { by: "badge"; kind: "level_30" | "max_level" | "maxed_profession" | "founding_member" }
  | { by: "tier"; kind: TieredAchievementKind; tier: AchievementTier }
  | { by: "sixties"; n: number } // characters at 60
  | { by: "raid"; n: number } // different raid bosses
  | { by: "parse"; n: number }
  | { by: "lucky"; n: number } // won a drop with this % chance or less
  | { by: "mvp" }
  | { by: "champion" };

export type LookPart = "title" | "frame" | "color";
export type LookOption = { key: string; name: string; need: Need };

export const LOOKS: Record<LookPart, LookOption[]> = {
  title: [
    { key: "founder", name: "Founder", need: { by: "badge", kind: "founding_member" } },
    { key: "veteran", name: "Veteran of Azeroth", need: { by: "badge", kind: "max_level" } },
    { key: "artisan", name: "Master Artisan", need: { by: "badge", kind: "maxed_profession" } },
    { key: "angler", name: "Salty Angler", need: { by: "tier", kind: "fish_caught", tier: "Silver" } },
    { key: "quester", name: "Loremaster", need: { by: "tier", kind: "quests_completed", tier: "Gold" } },
    { key: "hunter", name: "Monster Hunter", need: { by: "tier", kind: "creatures_killed", tier: "Gold" } },
    { key: "warmonger", name: "Warmonger", need: { by: "tier", kind: "honorable_kills", tier: "Gold" } },
    { key: "goblin", name: "Auction Goblin", need: { by: "tier", kind: "auctions_posted", tier: "Platinum" } },
    { key: "epic", name: "Clad in Purple", need: { by: "tier", kind: "epic_gear", tier: "Platinum" } },
    { key: "slayer", name: "Boss Slayer", need: { by: "tier", kind: "boss_kills", tier: "Gold" } },
    { key: "altoholic", name: "Altoholic", need: { by: "sixties", n: 3 } },
    { key: "lucky", name: "Blessed by RNG", need: { by: "lucky", n: 2 } },
    { key: "champion", name: "Weekly Champion", need: { by: "champion" } },
    { key: "mvp", name: "Most Valuable Player", need: { by: "mvp" } },
  ],
  frame: [
    { key: "bronze", name: "Bronze", need: { by: "badge", kind: "level_30" } },
    { key: "steel", name: "Steel", need: { by: "badge", kind: "max_level" } },
    { key: "tide", name: "Tide", need: { by: "tier", kind: "fish_caught", tier: "Gold" } },
    { key: "blood", name: "Blood", need: { by: "tier", kind: "honorable_kills", tier: "Silver" } },
    { key: "grove", name: "Grove", need: { by: "tier", kind: "quests_completed", tier: "Platinum" } },
    { key: "ember", name: "Ember", need: { by: "raid", n: 5 } },
    { key: "void", name: "Void", need: { by: "parse", n: 75 } },
    { key: "crown", name: "Crowned", need: { by: "mvp" } },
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

export type Look = { title: string | null; frame: string | null; color: string | null };
export const PLAIN: Look = { title: null, frame: null, color: null };
export const PARTS: LookPart[] = ["title", "frame", "color"];
// Everyone's, for the pages. chars says whose each character is.
export type AllLooks = { looks: Record<string, Look>; chars: Record<string, string> };
// at: when the unlocks were checked
export type MyLooks = { at: number; me: string; name: string; main: { id: string; cls: string } | null; look: Look; open: Record<LookPart, string[]>; how: Record<LookPart, Record<string, string>> };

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
  return out;
}
