// How the parse board ranks people (2026-12-24, from the site review). Pure.
//
// An average only compares fairly over the same bosses: one good kill used
// to top a board of people averaged over eleven. Damage and healing parses
// are different contests, so someone who did both is ranked in each.

import type { BestParse } from "./parseBoard";

export type Metric = "dps" | "hps";
export type PlayerParses = { player: string; className: string; by: Map<string, BestParse> };

export function playersOf(all: BestParse[], metric: Metric): PlayerParses[] {
  const out = new Map<string, PlayerParses>();
  for (const p of all) {
    if (p.metric !== metric) continue;
    const k = p.player.toLowerCase();
    if (!out.has(k)) out.set(k, { player: p.player, className: p.className, by: new Map() });
    out.get(k)!.by.set(p.boss, p);
  }
  return [...out.values()];
}

export type Ranked = PlayerParses & { place: number; avg: number; exact: number };
export type Missing = PlayerParses & { missing: string[] };

// Everyone with a parse on every boss chosen, by average; then who's short
export function rankOn(players: PlayerParses[], bosses: string[]): { ranked: Ranked[]; short: Missing[] } {
  const ranked: Ranked[] = [];
  const short: Missing[] = [];
  for (const p of players) {
    const missing = bosses.filter((b) => !p.by.has(b));
    if (missing.length || !bosses.length) {
      if (missing.length < bosses.length) short.push({ ...p, missing });
      continue;
    }
    const exact = bosses.reduce((n, b) => n + p.by.get(b)!.percent, 0) / bosses.length;
    ranked.push({ ...p, exact, avg: Math.round(exact * 10) / 10, place: 0 });
  }
  return { ranked: placed(ranked), short: short.sort((a, b) => a.missing.length - b.missing.length || a.player.localeCompare(b.player)) };
}

// Everyone, each over the bosses they happen to have
export const rankOpen = (players: PlayerParses[]): Ranked[] =>
  placed(
    players.map((p) => {
      const exact = [...p.by.values()].reduce((n, x) => n + x.percent, 0) / p.by.size;
      return { ...p, exact, avg: Math.round(exact * 10) / 10, place: 0 };
    })
  );

// The same average shares a place
function placed(l: Ranked[]): Ranked[] {
  const s = l.sort((a, b) => b.exact - a.exact || b.by.size - a.by.size || a.player.localeCompare(b.player));
  s.forEach((r, i) => { r.place = i && Math.abs(s[i - 1].exact - r.exact) < 1e-9 ? s[i - 1].place : i + 1; });
  return s;
}

// The bosses every one of these people has a parse on
export function sharedBosses(players: PlayerParses[], names: Set<string>, order: string[]): string[] {
  const mine = players.filter((p) => names.has(p.player.toLowerCase()));
  return mine.length ? order.filter((b) => mine.every((p) => p.by.has(b))) : [];
}
