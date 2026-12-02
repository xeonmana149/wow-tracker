import Link from "next/link";
import { notFound } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { formatAmount, formatDuration, type RunRow } from "../../../../lib/runs";

// Every dungeon and raid run this character logged (2026-12-03) - see
// sql/instance-runs.sql. Each opens a full breakdown.
export const dynamic = "force-dynamic";

export default async function RunsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: character } = await supabase.from("characters").select("id, name").eq("id", id).single();
  if (!character) notFound();
  const { data } = await supabase
    .from("instance_runs")
    .select("id, run_key, character_id, instance, difficulty, kind, started_at, ended_at, duration_s, kills, bosses_killed, deaths, group_size, data")
    .eq("character_id", id)
    .order("started_at", { ascending: false })
    .limit(100);
  const runs = (data ?? []) as RunRow[];

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <Link href={`/character/${id}`} className="text-sm text-gray-400">
        ← {character.name}
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Dungeon & raid runs</h1>
      <p className="mt-1 text-sm text-gray-400">
        From the game&apos;s combat log: the tracker addon turns <code>/combatlog</code> on inside dungeons and raids, and the
        tray app uploads each run once it&apos;s over.
      </p>

      {runs.length === 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          No runs yet. Run a dungeon with the tray app open and it shows up here about half an hour after you leave.
        </section>
      ) : (
        <section className="mt-4 overflow-x-auto rounded bg-neutral-800 p-2 md:p-4">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase text-gray-400">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Where</th>
                <th className="p-2 text-right">Time</th>
                <th className="p-2 text-right">Bosses</th>
                <th className="p-2 text-right">Deaths</th>
                <th className="p-2 text-right">Your DPS</th>
                <th className="p-2">Top damage</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const me = r.data.group.find((p) => p.isLogger);
                const top = r.data.group[0];
                return (
                  <tr key={r.id} className="border-t border-neutral-700 hover:bg-neutral-700/40">
                    <td className="p-2 whitespace-nowrap text-gray-400">
                      {new Date(r.started_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </td>
                    <td className="p-2">
                      <Link href={`/character/${id}/runs/${r.id}`} className="font-semibold hover:underline">
                        {r.instance}
                      </Link>
                      <span className="ml-2 text-xs text-gray-500">
                        {r.kind === "raid" ? "Raid" : "Dungeon"} · {r.group_size} {r.group_size === 1 ? "player" : "players"}
                      </span>
                    </td>
                    <td className="p-2 text-right tabular-nums">{formatDuration(r.duration_s)}</td>
                    <td className="p-2 text-right tabular-nums">
                      {r.bosses_killed}
                      {r.data.bosses.length > r.bosses_killed ? <span className="text-gray-500">/{r.data.bosses.length}</span> : null}
                    </td>
                    <td className="p-2 text-right tabular-nums">{r.deaths}</td>
                    <td className="p-2 text-right tabular-nums">{me ? formatAmount(me.dps) : "–"}</td>
                    <td className="p-2 text-gray-300">
                      {top ? `${top.name} · ${formatAmount(top.damage)}` : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
