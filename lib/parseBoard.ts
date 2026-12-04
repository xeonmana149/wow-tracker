// Server only (runParses reads FOREVERLOGS_API_KEY). Everyone's best parse
// per boss from uploaded instance runs (2026-12-03) - shared by the
// Leaderboards table (/api/leaderboards/runs) and /leaderboards/parses.
import { supabase } from "./supabase";
import { runParses } from "./foreverLogs";
import { identify } from "./runClass";
import { isRaid, joinSplitRuns, type RunRow } from "./runs";

export type BestParse = {
  player: string;
  className: string;
  boss: string;
  location: string;
  percent: number;
  amount: number;
  metric: "dps" | "hps";
  runId: string;
  characterId: string; // the run's logger, whose pages hold the breakdown
};

export async function loadBestParses(): Promise<{
  best: BestParse[];
  byName: Map<string, { id: string; name: string; class: string | null }>;
}> {
  const { data } = await supabase
    .from("instance_runs")
    .select("id, run_key, character_id, instance, difficulty, kind, started_at, ended_at, duration_s, kills, bosses_killed, deaths, group_size, data")
    .gt("bosses_killed", 0)
    .order("started_at", { ascending: false })
    .limit(300);
  // Raids only (2026-12-03): dungeons have no parses
  const runs = joinSplitRuns((data ?? []) as RunRow[]).filter((r) => isRaid(r));

  const names = new Set<string>();
  for (const r of runs) for (const p of r.data.group) if (p.name) names.add(p.name);
  const { data: tracked } = names.size
    ? await supabase.from("characters").select("id, name, class").in("name", [...names].slice(0, 500))
    : { data: [] as { id: string; name: string; class: string | null }[] };
  const byName = new Map((tracked ?? []).map((c) => [String(c.name).toLowerCase(), c]));

  const best = new Map<string, BestParse>();
  for (const run of runs) {
    // Class from the tracked character, else worked out from their spells
    const guessed = new Map(run.data.group.map((p) => [p.name.toLowerCase(), identify(p).cls]));
    const classOf = (n: string) => byName.get(n.toLowerCase())?.class ?? guessed.get(n.toLowerCase()) ?? null;
    for (const bp of await runParses(run, classOf)) {
      for (const p of bp.parses) {
        const key = `${p.player.toLowerCase()}|${bp.boss}`;
        if ((best.get(key)?.percent ?? -1) >= p.percent) continue;
        best.set(key, { ...p, boss: bp.boss, location: bp.location, runId: run.id, characterId: run.character_id });
      }
    }
  }
  return { best: [...best.values()], byName };
}
