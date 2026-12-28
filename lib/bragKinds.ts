// Activity posts that make sense as a picture to share (2026-12-24)
const TITLES: Record<string, string> = {
  level_up: "Level up", achievement_earned: "Achievement", account_achievement_earned: "Achievement", legacy_completed: "Legacy Challenge",
  boss_first_kill: "First clear", boss_clear: "Dungeon clear", rare_kill: "Rare kill", epic_gear: "New epic", item_won: "Epic loot", item_looted: "Epic loot",
  item_crafted: "Crafted", profession_maxed: "Profession maxed", reputation_milestone: "Reputation", mount_learned: "New mount", riding_learned: "Riding", pvp_rank_up: "PvP rank", gold_milestone: "Gold milestone",
};
export const bragTitle = (kind: string): string | null => TITLES[kind] ?? null;
