// The game's rules for missing (used by lib/statInfo.ts and the gear comparison)

// A raid boss is 3 levels above you (63 at 60), with 5 defense a level
export const bossLevel = (level: number) => level + 3;

// Chance a special attack (or a one-weapon swing) misses a target with
// `targetDefense`, before your hit
export function baseMiss(skill: number, targetDefense: number): number {
  const gap = targetDefense - skill;
  if (gap > 10) return 5 + gap * 0.2;
  if (gap > 0) return 5 + gap * 0.1;
  return Math.max(0, 5 + gap * 0.04);
}

// Hit from gear counts 1% less when the target's defense is more than 10
// over your weapon skill
export const hitPenalty = (skill: number, targetDefense: number) => (targetDefense - skill > 10 ? 1 : 0);
