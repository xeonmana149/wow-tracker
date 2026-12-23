// Gold statistics ("Total gold acquired", "Most gold ever owned") only show
// to the player whose they are (2026-12-24). Pages are built without
// knowing who's looking, so they leave these out, and the player's own
// browser asks /api/statistics/gold for them.

// The game writes every amount of money with coin pictures
export const isGoldStat = (s: { value: string | null }) => !!s.value?.includes("MoneyFrame");
export const withoutGold = <T extends { value: string | null }>(l: T[]) => l.filter((s) => !isGoldStat(s));

// Badges counted in gold: others see the tier reached, not the amount
export const GOLD_BADGES = new Set(["gold", "auction_gold"]);
export const withoutGoldAmounts = <T extends { key: string; value: number | null }>(l: T[]) => l.map((i) => (GOLD_BADGES.has(i.key) ? { ...i, value: null } : i));
