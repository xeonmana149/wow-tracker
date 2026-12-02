import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { formatAmount, RUN_CLASS_COLORS, type RunRow } from "../../../lib/runs";
import { FOREVER_LOGS_URL, parseColor, runParses } from "../../../lib/foreverLogs";

// Parse leaderboard (2026-12-03, "add a parse ranking to leaderboard"): every
// tracked character's best parse on each boss from uploaded runs, scored
// against Forever Logs. Ranked by the average of those bests, like a
// "Best %" - one great kill on one boss doesn't top it on its own.
// ?boss=Name shows one boss's best parses instead.
export const dynamic = "force-dynamic";

type Best = { player: string; className: string; boss: string; location: string; percent: number; amount: number; metric: "dps" | "hps"; runId: string; characterId: string };

export default async function ParseLeaderboard({ searchParams }: { searchParams: Promise<{ boss?: string }> }) {
  const { boss: bossFilter } = await searchParams;
  const { data } = await supabase
    .from("instance_runs")
    .select("id, run_key, character_id, instance, difficulty, kind, started_at, ended_at, duration_s, kills, bosses_killed, deaths, group_size, data")
    .gt("bosses_killed", 0)
    .order("started_at", { ascending: false })
    .limit(300);
  const runs = (data ?? []) as RunRow[];

  const names = new Set<string>();
  for (const r of runs) for (const p of r.data.group) if (p.name) names.add(p.name);
  const { data: tracked } = names.size
    ? await supabase.from("characters").select("id, name, class").in("name", [...names].slice(0, 500))
    : { data: [] as { id: string; name: string; class: string | null }[] };
  const byName = new Map((tracked ?? []).map((c) => [String(c.name).toLowerCase(), c]));

  // Best parse per player per boss
  const best = new Map<string, Best>();
  for (const run of runs) {
    for (const bp of await runParses(run, (n) => byName.get(n.toLowerCase())?.class)) {
      for (const p of bp.parses) {
        const key = `${p.player.toLowerCase()}|${bp.boss}`;
        if ((best.get(key)?.percent ?? -1) >= p.percent) continue;
        best.set(key, { ...p, boss: bp.boss, location: bp.location, runId: run.id, characterId: run.character_id });
      }
    }
  }
  const all = [...best.values()];
  const bossNames = [...new Set(all.map((b) => `${b.location}|${b.boss}`))].sort();

  // Overall: average of each player's best per boss
  const perPlayer = new Map<string, Best[]>();
  for (const b of all) {
    const k = b.player.toLowerCase();
    perPlayer.set(k, [...(perPlayer.get(k) ?? []), b]);
  }
  const overall = [...perPlayer.values()]
    .map((list) => ({
      player: list[0].player,
      className: list[0].className,
      avg: Math.round(list.reduce((s, b) => s + b.percent, 0) / list.length),
      top: list.reduce((a, b) => (b.percent > a.percent ? b : a)),
      bosses: list.length,
    }))
    .sort((a, b) => b.avg - a.avg || b.bosses - a.bosses);
  const oneBoss = bossFilter ? all.filter((b) => b.boss === bossFilter).sort((a, b) => b.percent - a.percent) : [];

  const charLink = (name: string) => {
    const c = byName.get(name.toLowerCase());
    return c ? `/character/${c.id}` : null;
  };
  const NameLink = ({ name, className }: { name: string; className: string }) => {
    const href = charLink(name);
    const style = { color: RUN_CLASS_COLORS[className] };
    return href ? (
      <Link href={href} className="font-semibold hover:underline" style={style}>
        {name}
      </Link>
    ) : (
      <span className="font-semibold" style={style}>
        {name}
      </span>
    );
  };

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <Link href="/leaderboards" className="text-sm text-gray-400">
        ← Leaderboards
      </Link>
      <h1 className="mt-2 text-4xl font-bold">Parses</h1>
      <p className="mt-1 text-sm text-gray-400">
        Each tracked character&apos;s best DPS (or HPS for healers) on every boss from uploaded{" "}
        <Link href="/runs" className="text-blue-400 hover:underline">
          instance runs
        </Link>
        , as a percentile of every kill by their class on{" "}
        <a href={FOREVER_LOGS_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
          Forever Logs
        </a>
        . The overall board averages each character&apos;s best parse across the bosses they&apos;ve killed.
      </p>

      <nav className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link
          href="/leaderboards/parses"
          className={`rounded px-3 py-1 ${!bossFilter ? "bg-red-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}
        >
          Overall
        </Link>
        {bossNames.map((key) => {
          const [location, boss] = key.split("|");
          return (
            <Link
              key={key}
              href={`/leaderboards/parses?boss=${encodeURIComponent(boss)}`}
              title={location}
              className={`rounded px-3 py-1 ${bossFilter === boss ? "bg-red-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}
            >
              {boss}
            </Link>
          );
        })}
      </nav>

      {all.length === 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          No parses yet. They show up once a run with a boss kill is uploaded (tray app 2.2.66+, tracker addon 1.9.24+).
        </section>
      ) : bossFilter ? (
        <ol className="mt-4 flex flex-col gap-2">
          {oneBoss.map((b, i) => (
            <li key={b.player} className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-700 bg-neutral-900/40 p-3">
              <span className="w-8 text-center text-lg font-bold text-gray-400">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <NameLink name={b.player} className={b.className} />
                <div className="text-xs text-gray-500">
                  {b.className} · {formatAmount(b.amount)} {b.metric.toUpperCase()} ·{" "}
                  <Link href={`/character/${b.characterId}/runs/${b.runId}`} className="hover:underline">
                    the run
                  </Link>
                </div>
              </div>
              <span className="text-2xl font-bold tabular-nums" style={{ color: parseColor(b.percent) }}>
                {b.percent}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="mt-4 flex flex-col gap-2">
          {overall.map((o, i) => (
            <li key={o.player} className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-700 bg-neutral-900/40 p-3">
              <span className="w-8 text-center text-lg font-bold text-gray-400">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <NameLink name={o.player} className={o.className} />
                <div className="text-xs text-gray-500">
                  {o.className} · {o.bosses} {o.bosses === 1 ? "boss" : "bosses"} · best{" "}
                  <span style={{ color: parseColor(o.top.percent) }}>{o.top.percent}</span> on {o.top.boss}
                </div>
              </div>
              <span className="text-2xl font-bold tabular-nums" style={{ color: parseColor(o.avg) }}>
                {o.avg}
              </span>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
