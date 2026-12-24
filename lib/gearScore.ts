// GearScore from worn gear, by TacoTip's formula (MIT; kebabstorm / AcidBomb,
// based on GearScoreLite by Mirrikat45), so the number is the one players see
// in game. OneForAll uses the same formula. Pure, for server and pages.

// A character's score; level: average item level
export type GearScore = { score: number; level: number };
export type ScoredItem = { slot: string; quality: number; level: number; twoHand: boolean };

const WEIGHT: Record<string, number> = {
  Head: 1, Neck: 0.5625, Shoulders: 0.75, Back: 0.5625, Chest: 1, Wrists: 0.5625, Hands: 0.75, Waist: 0.75, Legs: 1, Feet: 0.75,
  "Ring 1": 0.5625, "Ring 2": 0.5625, "Trinket 1": 0.5625, "Trinket 2": 0.5625, "Main Hand": 1, "Off Hand": 1, "Ranged / Relic": 0.3164,
};
// [a, b] by quality: (item level - a) / b
const HIGH: Record<number, [number, number]> = { 4: [91.45, 0.65], 3: [81.375, 0.8125], 2: [73, 1] };
const LOW: Record<number, [number, number]> = { 4: [26, 1.2], 3: [0.75, 1.8], 2: [8, 2] };
const EPIC: [number, number] = [0.25, 1.6275]; // epics below item level 100

const QUALITY: Record<string, number> = { "9d9d9d": 0, ffffff: 1, "1eff00": 2, "0070dd": 3, a335ee: 4, ff8000: 5 };
export const qualityOf = (color: string | null | undefined): number | undefined => QUALITY[(color ?? "").replace("#", "").toLowerCase()];
export const scored = (slot: string) => slot in WEIGHT; // not shirts and tabards

export function itemScore(i: ScoredItem): number {
  let q = i.quality;
  let scale = 1;
  if (q === 5) [q, scale] = [4, 1.3];
  else if (q < 2) [q, scale] = [2, 0.005];
  if (q > 4) return 0;
  const low = i.level <= 120 || i.level < (q === 4 ? 168 : q === 3 ? 148 : 138);
  const [a, b] = q === 4 && i.level < 100 ? EPIC : (low ? LOW : HIGH)[q];
  return Math.max(0, Math.floor(((i.level - a) / b) * (i.twoHand ? 2 : WEIGHT[i.slot] ?? 0) * 1.8618 * scale));
}

// Hunters: the bow counts for more, and melee weapons for less beside one.
export function gearScore(worn: ScoredItem[], cls: string): GearScore | null {
  const items = worn.filter((i) => scored(i.slot));
  const has = (slot: string) => items.some((i) => i.slot === slot);
  const hunter = cls === "Hunter";
  let total = 0;
  for (const i of items) {
    let s = itemScore(i);
    const hand = i.slot === "Main Hand" || i.slot === "Off Hand";
    if (hunter && i.slot === "Ranged / Relic") s *= 5.3224;
    if (hunter && hand && has("Ranged / Relic")) s *= 0.3164;
    if (i.twoHand && hand && has("Main Hand") && has("Off Hand")) s *= 0.5;
    total += s;
  }
  if (total <= 0) return null;
  return { score: Math.max(1, Math.floor(total)), level: Math.floor(items.reduce((n, i) => n + i.level, 0) / items.length) };
}

// TacoTip's steps of 200, in shades that read on the site's dark background
const STEPS = ["#9d9d9d", "#ffffff", "#1eff00", "#4d9dff", "#c77dff", "#ff9f1a", "#ff5a5a"];
export const gearScoreColor = (score: number) => STEPS[Math.max(0, Math.min(6, Math.ceil(score / 200) - 1))];
