import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { allRaids, RAID_ZONES, WCL_URL, wclColor, wclConfigured, wclRankings } from "../../lib/warcraftLogs";
import GameIcon from "../GameIcon";

// The Raids tab's rankings (2026-12-03, "show the page like this with
// parse breakdown, kills etc, avg"): every tracked character's Warcraft
// Logs Forever numbers in one raid, best performance average first.
export default async function WclBoard({ zoneId, metric, base }: { zoneId: number; metric: "dps" | "hps"; base: string }) {
  const zone = RAID_ZONES.find((z) => z.id === zoneId) ?? RAID_ZONES[0];
  // Raiders only: each character asked about costs points (lib/warcraftLogs)
  const { data: chars } = await supabase.from("characters").select("id, name, class, ruleset").gte("level", 58).limit(500);
  const ranks = wclConfigured() ? await wclRankings(chars ?? [], metric) : null;
  const rows = (chars ?? [])
    .map((c) => ({ c, w: ranks?.get(String(c.name).toLowerCase()) }))
    .map(({ c, w }) => ({ c, w, z: w?.zones.find((z) => z.zoneId === zone.id) }))
    .filter((r) => r.z && (r.z.kills > 0 || r.z.best != null))
    .sort((a, b) => (b.z!.best ?? -1) - (a.z!.best ?? -1));
  // Everyone with a parse in any raid, best average first
  const overall = (chars ?? [])
    .map((c) => ({ c, w: ranks?.get(String(c.name).toLowerCase()) }))
    .map(({ c, w }) => ({ c, w, all: allRaids(w) }))
    .filter((r) => r.all?.best != null)
    .sort((a, b) => b.all!.best! - a.all!.best!);
  const link = (z: number, m: string) => `${base}&zone=${z}&metric=${m}`;

  return (
    <section className="mt-4 rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Our characters</h2>
        <div className="flex flex-wrap gap-1 text-xs">
          {RAID_ZONES.map((z) => (
            <Link
              key={z.id}
              href={link(z.id, metric)}
              className={`rounded border px-2 py-1 ${z.id === zone.id ? "border-amber-500 bg-amber-900/40 text-amber-200" : "border-neutral-600 text-gray-300 hover:bg-neutral-700"}`}
            >
              {z.name}
            </Link>
          ))}
          <span className="mx-1 w-px bg-neutral-600" />
          {(["dps", "hps"] as const).map((m) => (
            <Link
              key={m}
              href={link(zone.id, m)}
              className={`rounded border px-2 py-1 ${m === metric ? "border-amber-500 bg-amber-900/40 text-amber-200" : "border-neutral-600 text-gray-300 hover:bg-neutral-700"}`}
            >
              {m === "dps" ? "Damage" : "Healing"}
            </Link>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        From{" "}
        <a href={WCL_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
          Warcraft Logs Forever
        </a>
        : kills uploaded there, scored against everyone else&apos;s. Upload a raid log there to show up.
      </p>
      {overall.length > 0 && (
        <div className="mt-3 rounded bg-neutral-900/50 p-3">
          <h3 className="font-semibold">
            Average parse, all raids{" "}
            <span className="text-xs font-normal text-gray-400">
              best {metric === "hps" ? "healing" : "damage"} parse on each boss, averaged over every boss
            </span>
          </h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs uppercase text-gray-400">
                <tr>
                  <th className="p-2">Player</th>
                  <th className="p-2 text-right">All raids</th>
                  {RAID_ZONES.map((r) => (
                    <th key={r.id} className="p-2 text-right">
                      {r.name}
                    </th>
                  ))}
                  <th className="p-2 text-right">Bosses</th>
                  <th className="p-2 text-right">Kills</th>
                </tr>
              </thead>
              <tbody>
                {overall.map(({ c, w, all }) => (
                  <tr key={c.id} className="border-t border-neutral-700">
                    <td className="p-2">
                      <Link href={`/character/${c.id}/runs?tab=raids&metric=${metric}`} className="flex items-center gap-2 font-semibold hover:underline">
                        <GameIcon src={characterAvatarUrl(c.id)} name={c.class ? classIcon(c.class) : null} label={c.name} size={26} round />
                        {c.name}
                      </Link>
                    </td>
                    <td className="p-2 text-right text-base font-bold tabular-nums" style={{ color: wclColor(all!.best) }}>
                      {all!.best!.toFixed(1)}
                    </td>
                    {RAID_ZONES.map((r) => {
                      const best = w!.zones.find((x) => x.zoneId === r.id)?.best;
                      return (
                        <td key={r.id} className="p-2 text-right tabular-nums" style={{ color: wclColor(best) }}>
                          {best != null ? best.toFixed(1) : "-"}
                        </td>
                      );
                    })}
                    <td className="p-2 text-right tabular-nums">{all!.bosses}</td>
                    <td className="p-2 text-right tabular-nums">{all!.kills}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {overall.length > 0 && <h3 className="mt-4 font-semibold">{zone.name}</h3>}
      {!wclConfigured() || ranks === null ? (
        <p className="mt-3 text-sm text-gray-500">Warcraft Logs can&apos;t be reached right now.</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">
          No tracked character has a ranked {zone.name} kill on Warcraft Logs yet.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase text-gray-400">
              <tr>
                <th className="p-2">Player</th>
                <th className="p-2 text-right">Best perf. avg</th>
                <th className="p-2 text-right">Median</th>
                <th className="p-2 text-right">Kills</th>
                <th className="p-2 text-right">All stars</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, w, z }) => (
                <tr key={c.id} className="border-t border-neutral-700">
                  <td className="p-2">
                    <Link href={`/character/${c.id}/runs?tab=raids&zone=${zone.id}`} className="flex items-center gap-2 font-semibold hover:underline">
                      <GameIcon src={characterAvatarUrl(c.id)} name={c.class ? classIcon(c.class) : null} label={c.name} size={26} round />
                      {c.name}
                    </Link>
                  </td>
                  <td className="p-2 text-right font-semibold tabular-nums" style={{ color: wclColor(z!.best) }}>
                    {z!.best != null ? z!.best.toFixed(1) : "-"}
                  </td>
                  <td className="p-2 text-right tabular-nums" style={{ color: wclColor(z!.median) }}>
                    {z!.median != null ? z!.median.toFixed(1) : "-"}
                  </td>
                  <td className="p-2 text-right tabular-nums">{z!.kills}</td>
                  <td className="p-2 text-right tabular-nums">
                    {z!.allStars ? (
                      <a href={w!.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {Math.round(z!.allStars.points)}
                        {z!.allStars.rank ? <span className="ml-1 text-gray-500">#{z!.allStars.rank}</span> : null}
                      </a>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
