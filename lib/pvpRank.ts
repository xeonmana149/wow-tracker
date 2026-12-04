// PvP rank names (2026-12-01: "hook up the pvp rank here, and instead of
// just saying 3 can it say the rank name too?").
//
// The addon reads both the rank number and its title off the game's own
// Player vs. Player panel (pvpRank.rank / pvpRank.rankName). The number is
// saved as characters.top_pvp_rank; the title goes into characters.pvp as
// rankName (lib/importLogic.ts). A character synced before that has no
// title yet, so the classic titles below stand in - rank 0 is "Civilian",
// as this server's panel calls it.

const HORDE = [
  "Civilian", "Scout", "Grunt", "Sergeant", "Senior Sergeant", "First Sergeant", "Stone Guard",
  "Blood Guard", "Legionnaire", "Centurion", "Champion", "Lieutenant General", "General", "Warlord",
  "High Warlord",
];
const ALLIANCE = [
  "Civilian", "Private", "Corporal", "Sergeant", "Master Sergeant", "Sergeant Major", "Knight",
  "Knight-Lieutenant", "Knight-Captain", "Knight-Champion", "Lieutenant Commander", "Commander",
  "Marshal", "Field Marshal", "Grand Marshal",
];

export function pvpRankName(rank: number, faction?: string | null, reported?: string | null): string | null {
  // The panel can read "Rank 3 - Sergeant"; only the title part is kept
  const title = typeof reported === "string" ? reported.replace(/^\s*rank\s*\d+\s*[-:–—]\s*/i, "").trim() : "";
  if (title && !/^\d+$/.test(title) && !/^rank\s*\d+$/i.test(title)) return title;
  const list = faction === "Alliance" ? ALLIANCE : faction === "Horde" ? HORDE : null;
  if (list) return list[rank] ?? null;
  return rank === 0 ? "Civilian" : null;
}

// "Sergeant (Rank 3)", or "Rank 3" with no title; null with no rank read yet.
export function pvpRankLabel(
  rank: number | null | undefined,
  faction?: string | null,
  reported?: string | null
): string | null {
  if (typeof rank !== "number" || !Number.isFinite(rank)) return null;
  const name = pvpRankName(rank, faction, reported);
  return name ? `${name} (Rank ${rank})` : `Rank ${rank}`;
}
