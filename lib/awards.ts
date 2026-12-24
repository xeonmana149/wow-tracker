// Weekly player awards (2026-12-24): friends vote on the week that just
// finished, until the next one does. Nobody can vote for themself, and it
// takes two votes to win, so one person can't hand one out alone.
export const AWARDS = { mvp: "Most valuable player", lucky: "Luckiest player", funny: "Funniest death" } as const;
export type AwardKey = keyof typeof AWARDS;
export const AWARD_KEYS = Object.keys(AWARDS) as AwardKey[];
export const TO_WIN = 2;
export type Picks = Partial<Record<AwardKey, string>>; // a player's id, or for `funny` the post's
export type Moment = { id: string; user: string; text: string };
export type AwardResult = { week: string; key: AwardKey; who: string[]; text: string | null; votes: number };
export type AwardView = {
  me: string;
  canVote: boolean;
  week: string;
  players: { id: string; name: string }[];
  moments: Moment[];
  votes: { by: string; name: string; picks: Picks }[];
};

// Who won, from everyone's picks. Level on votes shares it.
export function tally(picks: Picks[], key: AwardKey): { ids: string[]; votes: number } | null {
  const n = new Map<string, number>();
  for (const p of picks) if (p[key]) n.set(p[key], (n.get(p[key]) ?? 0) + 1);
  const votes = Math.max(0, ...n.values());
  return votes >= TO_WIN ? { ids: [...n].filter(([, v]) => v === votes).map(([id]) => id), votes } : null;
}
