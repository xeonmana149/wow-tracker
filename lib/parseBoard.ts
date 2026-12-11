// Server only (reads the Warcraft Logs keys). Everyone's best parse per
// boss from uploaded instance runs (2026-12-03) - shared by the
// Leaderboards table (/api/leaderboards/runs) and /leaderboards/parses.
// Since 2026-12-11 the parses are Warcraft Logs Forever's own, for kills
// someone also uploaded there ("the parses here should be the wow forever
// logs and not our own").
import { supabase } from "./supabase";
import { runWclParses } from "./wclRaids";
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
    ? await supabase.from("characters").select("id, name, class, user_id").in("name", [...names].slice(0, 500))
    : { data: [] as { id: string; name: string; class: string | null; user_id: string | null }[] };
  const byName = new Map((tracked ?? []).map((c) => [String(c.name).toLowerCase(), c]));

  const best = new Map<string, BestParse>();
  for (const run of runs) {
    // Only the people in this run (a report holds the whole raid)
    const inRun = new Map(run.data.group.filter((p) => p.name).map((p) => [p.name.toLowerCase().replace(/[^a-z]/g, ""), p.name]));
    const memberIds = [...new Set(run.data.group.map((p) => byName.get(p.name.toLowerCase())?.user_id).filter(Boolean) as string[])];
    for (const bp of await runWclParses(run, { memberIds })) {
      for (const p of bp.parses) {
        const player = inRun.get(p.player.toLowerCase().replace(/[^a-z]/g, ""));
        if (!player) continue;
        const key = `${player.toLowerCase()}|${bp.boss}`;
        if ((best.get(key)?.percent ?? -1) >= p.percent) continue;
        best.set(key, {
          player,
          className: p.className,
          boss: bp.boss,
          location: run.instance,
          percent: p.percent,
          amount: p.amount,
          metric: p.metric,
          runId: run.id,
          characterId: run.character_id,
        });
      }
    }
  }
  return { best: [...best.values()], byName };
}
