// Server only (reads the Warcraft Logs keys). Everyone's best parse per
// boss from uploaded instance runs (2026-12-03) - shared by the
// Leaderboards table (/api/leaderboards/runs) and /leaderboards/parses.
// Since 2026-12-11 the parses are Warcraft Logs Forever's own, for kills
// someone also uploaded there ("the parses here should be the wow forever
// logs and not our own").
import { supabase } from "./supabase";
import { cachedRuns, runsSignature } from "./runCache";
import { stableCache } from "./stableCache";
import { inBatches } from "./inBatches";
import { runWclParses } from "./wclRaids";
import { isRaid, joinSplitRuns, type RunRow } from "./runs";
import { bossName, dungeonBossList, sameBoss } from "./foreverDungeons";
import { instanceBossList } from "./foreverLogs";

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

// Raid bosses each player was there to kill, by raid (parse or not)
export type RaidProgress = { raid: string; bosses: string[]; killed: Map<string, Set<string>> };

type BestParses = {
  whole: boolean; // false when Warcraft Logs couldn't answer for some runs
  best: BestParse[];
  all: (BestParse & { at: number })[]; // every parse, not just the best
  progress: RaidProgress[];
  byName: Map<string, { id: string; name: string; class: string | null }>;
};

// The last complete answer, until a run is added, renewed in the background.
// It takes a while to put together, most of all when Warcraft Logs won't
// answer, so an incomplete one is never saved over it.
const saved = stableCache(
  "best-parses-1",
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (runs: string) => {
    const got = await findBestParses();
    if (!got.whole) throw new Partial(got);
    return { ...got, progress: got.progress.map((p) => ({ ...p, killed: [...p.killed].map(([who, bosses]) => [who, [...bosses]] as const) })), byName: [...got.byName] };
  },
  15 * 60
);
class Partial extends Error {
  constructor(readonly got: BestParses) {
    super("Warcraft Logs couldn't answer for every raid");
  }
}

export async function loadBestParses(): Promise<BestParses> {
  const runs = await runsSignature().catch(() => null);
  if (!runs) return findBestParses();
  try {
    const got = await saved(runs);
    return { ...got, progress: got.progress.map((p) => ({ ...p, killed: new Map(p.killed.map(([who, bosses]) => [who, new Set(bosses)])) })), byName: new Map(got.byName) };
  } catch (e) {
    if (e instanceof Partial) return e.got;
    throw e;
  }
}

async function findBestParses(): Promise<BestParses> {
  const data = await cachedRuns((r) => r.bosses_killed > 0, 300); // lib/runCache (egress)
  // Raids only (2026-12-03): dungeons have no parses
  const runs = joinSplitRuns((data ?? []) as RunRow[]).filter((r) => isRaid(r));

  const names = new Set<string>();
  for (const r of runs) for (const p of r.data.group) if (p.name) names.add(p.name);
  const { data: tracked } = names.size
    ? await supabase.from("characters").select("id, name, class, user_id").in("name", [...names].slice(0, 500))
    : { data: [] as { id: string; name: string; class: string | null; user_id: string | null }[] };
  const byName = new Map((tracked ?? []).map((c) => [String(c.name).toLowerCase(), c]));

  // Several runs at once: one after another took half a minute when Warcraft
  // Logs' hourly allowance was used up
  let whole = true;
  const parsesOf = await inBatches(runs, 6, (run) =>
    runWclParses(run, {
      memberIds: [...new Set(run.data.group.map((p) => byName.get(p.name.toLowerCase())?.user_id).filter(Boolean) as string[])],
      onFail: (e) => {
        // A fight still waiting to be ranked is an answer
        if (!/not ranked yet/.test(String(e))) whole = false;
      },
    })
  );

  const best = new Map<string, BestParse>();
  const all: (BestParse & { at: number })[] = [];
  for (const [i, run] of runs.entries()) {
    // Only the people in this run (a report holds the whole raid)
    const inRun = new Map(run.data.group.filter((p) => p.name).map((p) => [p.name.toLowerCase().replace(/[^a-z]/g, ""), p.name]));
    for (const bp of parsesOf[i]) {
      for (const p of bp.parses) {
        const player = inRun.get(p.player.toLowerCase().replace(/[^a-z]/g, ""));
        if (!player) continue;
        const key = `${player.toLowerCase()}|${bp.boss}|${p.metric}`;
        const parse: BestParse = {
          player,
          className: p.className,
          boss: bp.boss,
          location: run.instance,
          percent: p.percent,
          amount: p.amount,
          metric: p.metric,
          runId: run.id,
          characterId: run.character_id,
        };
        all.push({ ...parse, at: Date.parse(run.started_at) / 1000 });
        if ((best.get(key)?.percent ?? -1) < p.percent) best.set(key, parse);
      }
    }
  }
  const progress = new Map<string, RaidProgress>();
  for (const run of runs) {
    const bosses = dungeonBossList(run.instance) ?? (await instanceBossList(run.instance));
    if (!bosses) continue;
    if (!progress.has(run.instance)) progress.set(run.instance, { raid: run.instance, bosses, killed: new Map() });
    const { killed } = progress.get(run.instance)!;
    for (const b of run.data.bosses) {
      const listed = b.kill ? bosses.find((e) => sameBoss(e, bossName(b.name))) : undefined;
      if (!listed) continue;
      for (const p of b.players) if (p.name) killed.set(p.name.toLowerCase(), (killed.get(p.name.toLowerCase()) ?? new Set()).add(listed));
    }
  }
  return { whole, best: [...best.values()], all, progress: [...progress.values()], byName };
}
