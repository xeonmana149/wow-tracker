import { NextResponse } from "next/server";
import { supabase } from "../../../../lib/supabase";
import { loadBestParses } from "../../../../lib/parseBoard";

// Run-based numbers for the Leaderboards table (2026-12-03): each tracked
// character's best parse per boss (Warcraft Logs Forever's parse for an uploaded kill, so it has
// to happen server-side where the API key is) and how many instance runs
// they've logged. Keyed by character id.
export const dynamic = "force-dynamic";

export async function GET() {
  const [{ best, byName }, { data: runRows }] = await Promise.all([
    loadBestParses(),
    supabase.from("instance_runs").select("character_id").limit(5000),
  ]);

  const parses: Record<string, Record<string, { percent: number; runId: string; loggerId: string; metric: string }>> = {};
  const bosses = new Map<string, string>(); // boss -> location
  for (const b of best) {
    const id = byName.get(b.player.toLowerCase())?.id;
    if (!id) continue;
    (parses[id] ??= {})[b.boss] = { percent: b.percent, runId: b.runId, loggerId: b.characterId, metric: b.metric };
    bosses.set(b.boss, b.location);
  }

  const runs: Record<string, number> = {};
  for (const r of runRows ?? []) runs[r.character_id] = (runs[r.character_id] ?? 0) + 1;

  return NextResponse.json(
    {
      parses,
      bosses: [...bosses.entries()].map(([boss, location]) => ({ boss, location })).sort((a, b) => a.boss.localeCompare(b.boss)),
      runs,
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
