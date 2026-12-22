import LocalTime from "../../../LocalTime";
import KindTabs from "../../../runs/KindTabs";
import Link from "next/link";
import RowLink from "../../../runs/RowLink";
import { notFound } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { cachedRuns } from "../../../../lib/runCache";
import { formatAmount, formatDuration, isRaid, joinSplitRuns, mergeSameRuns, placeName, type RunRow } from "../../../../lib/runs";
import { companions } from "../../../../lib/runRecords";
import { characterDamage } from "../../../../lib/charPerformance";
import { roleIn } from "../../../../lib/runRole";
import RoleIcon from "../../../runs/RoleIcon";
import { allRaids, RAID_ZONES, WCL_URL, wclColor, wclConfigured, wclRankings } from "../../../../lib/warcraftLogs";

// A character's Performance (2026-12-03, "show the page like this with
// parse breakdown, kills etc, avg and have that on each characters page
// that anyone can inspect", "categorize both raids and dungeons under their
// own tab"). ?tab=raids|dungeons.
//
// Raids: their Warcraft Logs Forever rankings for one raid (?zone=), like
// the character page there. Both tabs: their damage on every boss and in
// every run (2026-12-03, "keep track of total damage done per character
// too per boss fight and overall for each dungeon/raid run"), and the runs
// themselves - every run they were in, whoever logged it.
export const dynamic = "force-dynamic";

type Tab = "raids" | "dungeons";

function when(iso: string) {
  return <LocalTime iso={iso} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />;
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded bg-neutral-900/50 p-3">
      <dt className="text-xs uppercase text-gray-400">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums" style={color ? { color } : undefined}>
        {value}
      </dd>
    </div>
  );
}

async function WclPanel({ name, ruleset, base, zoneId, metric }: { name: string; ruleset: string | null; base: string; zoneId: number | null; metric: "dps" | "hps" }) {
  const ranks = wclConfigured() ? await wclRankings([{ name, ruleset }], metric, 20) : null;
  const w = ranks?.get(name.toLowerCase());
  const all = allRaids(w);
  // Opens on the raid they have the most kills in
  const most = w?.zones.reduce((a, b) => (b.kills > a.kills ? b : a)).zoneId;
  const zone = RAID_ZONES.find((z) => z.id === (zoneId ?? most)) ?? RAID_ZONES[0];
  const z = w?.zones.find((x) => x.zoneId === zone.id);
  const pill = (on: boolean) =>
    `rounded border px-2 py-1 ${on ? "border-amber-500 bg-amber-900/40 text-amber-200" : "border-neutral-600 text-gray-300 hover:bg-neutral-700"}`;
  return (
    <section className="mt-4 rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Raid rankings</h2>
        <div className="flex flex-wrap gap-1 text-xs">
          {RAID_ZONES.map((x) => (
            <Link key={x.id} href={`${base}&zone=${x.id}&metric=${metric}`} className={pill(x.id === zone.id)}>
              {x.name}
            </Link>
          ))}
          <span className="mx-1 w-px bg-neutral-600" />
          {(["dps", "hps"] as const).map((m) => (
            <Link key={m} href={`${base}&zone=${zone.id}&metric=${m}`} className={pill(m === metric)}>
              {m === "dps" ? "Damage" : "Healing"}
            </Link>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        From{" "}
        <a href={w?.url ?? WCL_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
          Warcraft Logs Forever
        </a>
        : kills uploaded there, scored against everyone else&apos;s.
      </p>
      {!wclConfigured() || ranks === null ? (
        <p className="mt-3 text-sm text-gray-500">Warcraft Logs can&apos;t be reached right now.</p>
      ) : !w || !z ? (
        <p className="mt-3 text-sm text-gray-500">
          {name} has no ranked raid kill on Warcraft Logs yet. Upload a raid log there and it shows up here.
        </p>
      ) : (
        <>
          {all?.best != null && (
            <p className="mt-3 rounded bg-neutral-900/50 p-3 text-sm">
              Average parse, all raids:{" "}
              <b className="text-xl tabular-nums" style={{ color: wclColor(all.best) }}>
                {all.best.toFixed(1)}
              </b>{" "}
              <span className="text-xs text-gray-400">
                best parse on each boss, over {all.bosses} {all.bosses === 1 ? "boss" : "bosses"}
              </span>
            </p>
          )}
          <h3 className="mt-3 font-semibold">{zone.name}</h3>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Best perf. avg" value={z.best != null ? z.best.toFixed(1) : "-"} color={wclColor(z.best)} />
            <Stat label="Median perf. avg" value={z.median != null ? z.median.toFixed(1) : "-"} color={wclColor(z.median)} />
            <Stat label="Kills logged" value={String(z.kills)} />
            <Stat
              label="All stars"
              value={z.allStars ? `${Math.round(z.allStars.points)}${z.allStars.rank ? ` · #${z.allStars.rank}` : ""}` : "-"}
            />
          </dl>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs uppercase text-gray-400">
                <tr>
                  <th className="p-2">Boss</th>
                  <th className="p-2 text-right">Best %</th>
                  <th className="p-2 text-right">Highest {metric === "dps" ? "DPS" : "HPS"}</th>
                  <th className="p-2 text-right">Kills</th>
                  <th className="p-2 text-right">Fastest</th>
                  <th className="p-2 text-right">Med</th>
                  <th className="p-2 text-right">All stars</th>
                </tr>
              </thead>
              <tbody>
                {z.bosses.map((b) => (
                  <tr key={b.encounterId} className="border-t border-neutral-700">
                    <td className="p-2 font-semibold">{b.boss}</td>
                    <td className="p-2 text-right font-semibold tabular-nums" style={{ color: wclColor(b.rankPercent) }}>
                      {b.rankPercent != null ? Math.floor(b.rankPercent) : "-"}
                    </td>
                    <td className="p-2 text-right tabular-nums">{b.bestAmount ? b.bestAmount.toFixed(1) : "-"}</td>
                    <td className="p-2 text-right tabular-nums">{b.totalKills}</td>
                    <td className="p-2 text-right tabular-nums">{b.fastestKill ? formatDuration(b.fastestKill / 1000) : "-"}</td>
                    <td className="p-2 text-right tabular-nums" style={{ color: wclColor(b.medianPercent) }}>
                      {b.medianPercent != null ? Math.floor(b.medianPercent) : "-"}
                    </td>
                    <td className="p-2 text-right tabular-nums">{b.allStars != null ? b.allStars.toFixed(2) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default async function PerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; zone?: string; metric?: string; instance?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = sp.tab === "raids" ? "raids" : "dungeons";
  const zoneId = Number(sp.zone) || null;
  const metric = sp.metric === "hps" ? "hps" : "dps";

  const { data: character } = await supabase.from("characters").select("id, name, class, ruleset").eq("id", id).single();
  if (!character) notFound();

  // Every run from everyone's uploads; this character's are the ones they
  // were in (they can be in a run someone else logged)
  const allRows = await cachedRuns(undefined, 1000); // lib/runCache (egress)
  const all = (allRows ?? []) as RunRow[];
  const me = character.name.toLowerCase();
  // The same run logged by several of us counts once, their own copy first
  const mine = mergeSameRuns(
    joinSplitRuns(all).filter((r) => r.character_id === id || (r.data.group ?? []).some((p) => p.name?.toLowerCase() === me)),
    (r) => r.character_id === id
  );
  const counts = { raids: mine.filter((r) => isRaid(r)).length, dungeons: mine.filter((r) => !isRaid(r)).length };
  const inTab = mine.filter((r) => isRaid(r) === (tab === "raids"));
  // One place's runs (2026-12-04, ?instance= from the Instances run list on
  // the Performance page)
  const placeCounts = new Map<string, number>();
  for (const r of inTab) placeCounts.set(placeName(r.instance), (placeCounts.get(placeName(r.instance)) ?? 0) + 1);
  const places = [...placeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const instance = sp.instance && placeCounts.has(sp.instance) ? sp.instance : null;
  const runs = instance ? inTab.filter((r) => placeName(r.instance) === instance) : inTab;
  const dmg = characterDamage(runs, character.name);
  const dmgByRun = new Map(dmg.runs.map((d) => [d.run.id, d]));

  const mates = companions(all, character.name).slice(0, 12);
  const mateNames = mates.map((m) => m.name);
  const { data: mateRows } = mateNames.length
    ? await supabase.from("characters").select("id, name").in("name", mateNames)
    : { data: [] as { id: string; name: string }[] };
  const mateId = new Map((mateRows ?? []).map((c) => [String(c.name).toLowerCase(), c.id as string]));
  const base = `/character/${id}/runs?tab=${tab}`;

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <Link href={`/character/${id}`} className="text-sm text-gray-400">
        ← {character.name}
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Performance</h1>
      <p className="mt-1 text-sm text-gray-400">
        {character.name}&apos;s runs from the game&apos;s combat log
        {tab === "raids" ? ", and raid rankings from Warcraft Logs Forever." : ". Dungeons have no parses."}
      </p>

      <KindTabs tab={tab} href={(t) => `/character/${id}/runs?tab=${t}`} counts={counts} />

      {tab === "raids" && <WclPanel name={character.name} ruleset={character.ruleset ?? null} base={base} zoneId={zoneId} metric={metric} />}

      {places.length > 1 ? (
        <div className="mt-4 flex flex-wrap gap-1 text-xs">
          {[["", inTab.length] as [string, number], ...places].map(([pl, n]) => (
            <Link
              key={pl || "all"}
              href={pl ? `${base}&instance=${encodeURIComponent(pl)}` : base}
              className={`rounded border px-2 py-1 ${
                (pl || null) === instance ? "border-amber-500 bg-amber-900/40 text-amber-200" : "border-neutral-600 text-gray-300 hover:bg-neutral-700"
              }`}
            >
              {pl || "All places"} <span className="text-gray-500">{n}</span>
            </Link>
          ))}
        </div>
      ) : null}

      {runs.length === 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          {tab === "raids"
            ? "No raid runs logged yet. Raid with the tray app open and it shows up here."
            : "No runs yet. Run a dungeon with the tray app open and it shows up here about 10 minutes after you leave."}
        </section>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Runs" value={String(dmg.total.runs)} />
            <Stat label="Total damage" value={formatAmount(dmg.total.damage)} />
            <Stat label="Damage on bosses" value={formatAmount(dmg.total.bossDamage)} />
            <Stat label="Total healing" value={formatAmount(dmg.total.healing)} />
          </dl>

          <section className="mt-4 overflow-x-auto rounded bg-neutral-800 p-2 md:p-4">
            <h2 className="px-2 font-bold md:px-0">Damage by boss</h2>
            <p className="px-2 text-xs text-gray-500 md:px-0">Every pull, kills and wipes; the best is the single kill with the most damage.</p>
            {dmg.bosses.length === 0 ? (
              <p className="mt-2 px-2 text-sm text-gray-500 md:px-0">No boss pulls yet.</p>
            ) : (
              <table className="mt-2 w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs uppercase text-gray-400">
                  <tr>
                    <th className="p-2">Boss</th>
                    <th className="p-2 text-right">Kills</th>
                    <th className="p-2 text-right">Pulls</th>
                    <th className="p-2 text-right">Total damage</th>
                    <th className="p-2 text-right">Best kill</th>
                    <th className="p-2 text-right">Best DPS</th>
                  </tr>
                </thead>
                <tbody>
                  {dmg.bosses.map((b) => (
                    <tr key={`${b.instance}|${b.boss}`} className="border-t border-neutral-700">
                      <td className="p-2">
                        <span className="font-semibold">{b.boss}</span>
                        <span className="ml-2 text-xs text-gray-500">{b.instance}</span>
                      </td>
                      <td className="p-2 text-right tabular-nums">{b.kills}</td>
                      <td className="p-2 text-right tabular-nums">{b.pulls}</td>
                      <td className="p-2 text-right tabular-nums">{formatAmount(b.damage)}</td>
                      <td className="p-2 text-right tabular-nums">
                        {b.best ? (
                          <Link href={`/character/${b.best.characterId}/runs/${b.best.runId}`} className="hover:underline">
                            {formatAmount(b.best.damage)}
                          </Link>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="p-2 text-right tabular-nums">{b.best ? formatAmount(b.best.dps) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="mt-4 overflow-x-auto rounded bg-neutral-800 p-2 md:p-4">
            <h2 className="px-2 font-bold md:px-0">Runs</h2>
            <table className="mt-2 w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs uppercase text-gray-400">
                <tr>
                  <th className="p-2">When</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">Where</th>
                  <th className="p-2 text-right">Time</th>
                  <th className="p-2 text-right">Bosses</th>
                  <th className="p-2 text-right">Deaths</th>
                  <th className="p-2 text-right">Damage</th>
                  <th className="p-2 text-right">DPS</th>
                  <th className="p-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const d = dmgByRun.get(r.id);
                  const role = roleIn(r, character.name, character.class);
                  return (
                    <RowLink key={r.id} href={`/character/${r.character_id}/runs/${r.id}`} className="border-t border-neutral-700 hover:bg-neutral-700/40">
                      <td className="p-2 whitespace-nowrap text-gray-400">{when(r.started_at)}</td>
                      <td className="p-2">{role ? <RoleIcon role={role} size={20} /> : <span className="text-gray-600">–</span>}</td>
                      <td className="p-2">
                        <Link href={`/character/${r.character_id}/runs/${r.id}`} className="font-semibold hover:underline">
                          {placeName(r.instance)}
                        </Link>
                        <span className="ml-2 text-xs text-gray-500">
                          {r.group_size} {r.group_size === 1 ? "player" : "players"}
                          {r.character_id !== id ? " · logged by a groupmate" : ""}
                        </span>
                      </td>
                      <td className="p-2 text-right tabular-nums">{formatDuration(r.duration_s)}</td>
                      <td className="p-2 text-right tabular-nums">{r.bosses_killed}</td>
                      <td className="p-2 text-right tabular-nums">{r.deaths}</td>
                      <td className="p-2 text-right tabular-nums">{d ? formatAmount(d.damage) : "–"}</td>
                      <td className="p-2 text-right tabular-nums">{d ? formatAmount(d.dps) : "–"}</td>
                      <td className="p-2 text-right tabular-nums text-gray-300">
                        {d ? (
                          <>
                            {Math.round(d.share * 100)}%<span className="ml-1 text-xs text-gray-500">#{d.rank}</span>
                          </>
                        ) : (
                          "–"
                        )}
                      </td>
                    </RowLink>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}

      {mates.length > 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Groups you run with</h2>
          <p className="text-xs text-gray-500">Everyone who shared a logged run with {character.name}, most runs first.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {mates.map((m) => {
              const mid = mateId.get(m.name.toLowerCase());
              return (
                <li key={m.name} className="flex items-center justify-between gap-2 rounded bg-neutral-900/40 px-3 py-2 text-sm">
                  {mid ? (
                    <Link href={`/character/${mid}`} className="min-w-0 truncate font-semibold hover:underline">
                      {m.name}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate font-semibold">{m.name}</span>
                  )}
                  <span className="shrink-0 text-xs tabular-nums text-gray-400">
                    {m.runs} {m.runs === 1 ? "run" : "runs"} · {m.kills} kills
                    {m.wipes ? <span className="text-red-300"> · {m.wipes} wipes</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
