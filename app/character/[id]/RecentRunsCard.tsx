import Link from "next/link";
import { formatAmount, formatDuration, type RunRow } from "../../../lib/runs";

// The last few dungeon and raid runs from the combat log (2026-12-03), with
// a link to all of them - see app/character/[id]/runs.
export default function RecentRunsCard({ characterId, runs }: { characterId: string; runs: RunRow[] }) {
  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Recent runs</h2>
        <Link href={`/character/${characterId}/runs`} className="rounded bg-blue-600 px-3 py-1 text-sm text-white">
          Performance
        </Link>
      </div>
      {runs.length === 0 ? (
        <p className="mt-2 text-sm text-gray-400">
          Dungeon and raid breakdowns appear here after a run, from the combat log the tracker addon turns on.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1.5">
          {runs.map((r) => {
            const me = r.data.group.find((p) => p.isLogger);
            return (
              <li key={r.id}>
                <Link
                  href={`/character/${characterId}/runs/${r.id}`}
                  className="flex items-baseline justify-between gap-2 rounded bg-neutral-900/40 px-2 py-1.5 text-sm hover:bg-neutral-700/50"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{r.instance}</span>
                    <span className="ml-2 text-xs text-gray-500">
                      {new Date(r.started_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-gray-400">
                    {formatDuration(r.duration_s)}
                    {me ? ` · ${formatAmount(me.dps)} DPS` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
