import { NextResponse } from "next/server";
import { supabase } from "../../../../lib/supabase";
import { TIER_POINTS, TIER_RANK, type AchievementTier } from "../../../../lib/achievements";

// Who's first on the Leaderboards' default board (2026-12-09, "the top of
// the page ... just to see whos at the top of leaderboard"), for the badge
// in the top bar. Same rules as the Leaderboards page's Points column with
// "Mains": each main's badge points, ties broken by more Platinum, then
// Gold, Silver, Copper badges. A true tie lists everyone.
export const revalidate = 300;

async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + PAGE - 1);
    if (error || !data) break;
    out.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return out;
}

type Char = { id: string; name: string; class: string | null; character_type: string | null; hidden: boolean | null };

export async function GET() {
  const [chars, ach] = await Promise.all([
    fetchAll<Char>("characters", "id, name, class, character_type, hidden"),
    fetchAll<{ character_id: string; kind: string; tier: AchievementTier | null }>("achievements", "character_id, kind, tier"),
  ]);
  const mains = chars.filter((c) => c.character_type === "Main" && !c.hidden);
  const scores = new Map(mains.map((c) => [c.id, { points: 0, tiers: [0, 0, 0, 0] }]));
  for (const a of ach) {
    const s = scores.get(a.character_id);
    if (!s || !a.tier) continue;
    s.points += TIER_POINTS[a.tier];
    s.tiers[3 - TIER_RANK[a.tier]]++; // Platinum first
  }
  const cmp = (a: { points: number; tiers: number[] }, b: { points: number; tiers: number[] }) =>
    b.points - a.points || b.tiers.reduce((d, n, i) => d || n - a.tiers[i], 0);
  const ranked = mains.map((c) => ({ c, s: scores.get(c.id)! })).sort((a, b) => cmp(a.s, b.s) || a.c.name.localeCompare(b.c.name));
  const top = ranked[0];
  if (!top || top.s.points <= 0) return NextResponse.json({ leaders: [], points: 0 });
  const leaders = ranked.filter((r) => cmp(r.s, top.s) === 0).map((r) => ({ id: r.c.id, name: r.c.name, class: r.c.class }));
  return NextResponse.json({ leaders, points: top.s.points });
}
