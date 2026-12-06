import LocalTime from "../../LocalTime";
import Link from "next/link";
import { formatAmount, formatDuration, type RunRow } from "../../../lib/runs";
import { roleIn } from "../../../lib/runRole";
import RoleIcon from "../../runs/RoleIcon";

// The last few dungeon and raid runs from the combat log (2026-12-03), with
// a link to all of them - see app/character/[id]/runs.
export default function RecentRunsCard({
  characterId,
  runs,
  name,
  cls,
}: {
  characterId: string;
  runs: RunRow[];
  name?: string;
  cls?: string | null;
}) {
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
            const me = (name && r.data.group.find((p) => p.name?.toLowerCase() === name.toLowerCase())) || r.data.group.find((p) => p.isLogger);
            const role = me ? roleIn(r, me.name, cls) : null;
            return (
              <li key={r.id}>
                <Link
                  href={`/character/${characterId}/runs/${r.id}`}
                  className="flex items-center justify-between gap-2 rounded bg-neutral-900/40 px-2 py-1.5 text-sm hover:bg-neutral-700/50"
                >
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    {role ? <RoleIcon role={role} size={18} /> : null}
                    <span className="truncate font-semibold">{r.instance}</span>
                    <span className="ml-2 text-xs text-gray-500">
                      <LocalTime iso={r.started_at} opts={{ month: "short", day: "numeric" }} />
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
