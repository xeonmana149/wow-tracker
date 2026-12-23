import { NextResponse } from "next/server";
import { supabase } from "../../../../lib/supabase";
import { loadBestParses } from "../../../../lib/parseBoard";
import { allRaids, wclConfigured, wclRankings } from "../../../../lib/warcraftLogs";

// Run-based numbers for the Leaderboards table (2026-12-03): each tracked
// character's best parse per boss (Warcraft Logs Forever's parse for an uploaded kill, so it has
// to happen server-side where the API key is) and how many instance runs
// they've logged. Keyed by character id.
export const dynamic = "force-dynamic";

// The same "Average raid parse" a character's own page shows: every ranked
// raid kill on Warcraft Logs, not only the ones logged here (2026-12-23, the
// two averages used to differ)
async function averages(): Promise<Record<string, number>> {
  if (!wclConfigured()) return {};
  const { data } = await supabase.from("characters").select("id, name, ruleset, main_role").eq("hidden", false).gte("level", 58).limit(500);
  const out: Record<string, number> = {};
  for (const metric of ["dps", "hps"] as const) {
    const list = (data ?? []).filter((c) => (c.main_role === "Healer") === (metric === "hps"));
    if (!list.length) continue;
    const ranks = await wclRankings(list, metric).catch(() => null);
    for (const c of list) {
      const avg = allRaids(ranks?.get(String(c.name).toLowerCase()))?.best;
      if (avg != null) out[c.id] = Math.round(avg * 10) / 10;
    }
  }
  return out;
}

export async function GET() {
  const [{ best, byName }, average, { data: runRows }] = await Promise.all([
    loadBestParses(),
    averages(),
    supabase.from("instance_runs").select("character_id").limit(5000),
  ]);

  const parses: Record<string, Record<string, { percent: number; runId: string; loggerId: string; metric: string }>> = {};
  const bosses = new Map<string, string>(); // boss -> location
  for (const b of best) {
    const id = byName.get(b.player.toLowerCase())?.id;
    if (!id) continue;
    if ((parses[id]?.[b.boss]?.percent ?? -1) >= b.percent) continue; // both a damage and a healing parse
    (parses[id] ??= {})[b.boss] = { percent: b.percent, runId: b.runId, loggerId: b.characterId, metric: b.metric };
    bosses.set(b.boss, b.location);
  }

  const runs: Record<string, number> = {};
  for (const r of runRows ?? []) runs[r.character_id] = (runs[r.character_id] ?? 0) + 1;

  return NextResponse.json(
    {
      parses,
      average,
      bosses: [...bosses.entries()].map(([boss, location]) => ({ boss, location })).sort((a, b) => a.boss.localeCompare(b.boss)),
      runs,
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}
