import LocalTime from "../LocalTime";
import KindTabs from "./KindTabs";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { cachedRuns } from "../../lib/runCache";
import { formatAmount, formatDuration, isRaid, joinSplitRuns, mergeSameRuns, placeName, placeZones, RUN_CLASS_COLORS, type RunRow } from "../../lib/runs";
import { identify, type PlayerIdentity } from "../../lib/runClass";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import GameIcon from "../GameIcon";
import { instanceArtUrl } from "../../lib/instanceArt";
import { bossEntry, bossUrl, dungeonBossList, dungeonHeaderUrl } from "../../lib/foreverDungeons";
import { instanceBossList } from "../../lib/foreverLogs";
import { STATUS_STYLE, runStatus, summarizeBosses, type RunStatus } from "../../lib/runBosses";
import { isWing, wingCleared } from "../../lib/instanceWings";
import { bossRecords, dangerousBosses, fastestClears } from "../../lib/runRecords";
import BossPortrait from "./BossPortrait";
import WclBoard from "./WclBoard";
import RaidZoneBoard, { type RaidParams } from "./RaidZoneBoard";
import RowLink from "./RowLink";
import RoleIcon from "./RoleIcon";
import { ROLE_LABEL, groupRoles, type Role } from "../../lib/runRole";
import { RAID_ZONES } from "../../lib/warcraftLogs";

// Performance (2026-12-03; was Instance Runs, "rename the instance runs
// page to performance ... categorize both raids and dungeons under their
// own tab"): ?tab=raids|dungeons. Both tabs have everyone's runs of that
// kind from the combat log - fastest clears, the best damage and healing,
// and the latest runs - and the Raids tab adds Warcraft Logs Forever
// rankings (app/runs/WclBoard.tsx). ?instance=Name narrows it to one place.
// Each run opens its full breakdown on the character's pages.
// Since 2026-12-22 this is the page's second view (?view=leaderboards);
// /runs itself opens on the runs (app/runs/page.tsx).
type Row = RunRow & { characters: { name: string; class: string | null } | null };

// A player's numbers only count for the top lists after this much fighting
const MIN_ACTIVE_SECONDS = 60;
// The least HPS that counts for the top healing list
const MIN_HPS = 25;

function when(iso: string) {
  return <LocalTime iso={iso} opts={{ month: "short", day: "numeric" }} />;
}

type Tab = "raids" | "dungeons";

export type BoardParams = { instance?: string; tab?: string; zone?: string; metric?: string } & RaidParams;

export default async function Leaderboards({ sp }: { sp: BoardParams }) {
  const { instance } = sp;
  const tab: Tab = sp.tab === "raids" ? "raids" : "dungeons";
  const kind = tab === "raids" ? "raid" : "dungeon";
  const zoneId = Number(sp.zone) || RAID_ZONES[0].id;
  const metric = sp.metric === "hps" ? "hps" : "dps";
  const tabLink = (t: Tab, place?: string) => `/runs?view=leaderboards&tab=${t}${place ? `&instance=${encodeURIComponent(place)}` : ""}`;
  // From the in-memory copy of every run (lib/runCache: egress)
  const inPlace = instance ? new Set(placeZones(instance)) : null;
  const data = await cachedRuns((r) => !inPlace || inPlace.has(r.instance), 600);
  // Raid or dungeon by place (lib/runs.ts isRaid), not the stored kind
  // and the same run logged by several of us counted once (mergeSameRuns)
  const runs = mergeSameRuns(joinSplitRuns((data ?? []) as unknown as Row[]).filter((r) => isRaid(r) === (kind === "raid")))
    // One side of Stratholme (lib/instanceWings.ts): the cache has both
    .filter((r) => !instance || !isWing(instance) || r.instance === instance)
    .slice(0, 400);

  // Every place with runs, for the filter (from an unfiltered count)
  // (the same run logged by several of us counted once)
  const placeRows = (await cachedRuns(undefined, 3000)).map((r) => ({ ...r, group: (r.data as RunRow["data"] | null)?.group, bosses: (r.data as RunRow["data"] | null)?.bosses }));
  const placeCounts = new Map<string, number>();
  const placeRuns = ((placeRows ?? []) as unknown as (RunRow & { group: RunRow["data"]["group"]; bosses: RunRow["data"]["bosses"] })[]).map((r) => ({ ...r, data: { group: r.group ?? [], bosses: r.bosses ?? [] } as unknown as RunRow["data"] }));
  for (const r of mergeSameRuns(joinSplitRuns(placeRuns).filter((x) => isRaid(x) === (kind === "raid")))) placeCounts.set(r.instance, (placeCounts.get(r.instance) ?? 0) + 1);
  const places = [...placeCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  // Bosses that wipe groups most, and each boss's records
  const danger = dangerousBosses(runs).filter((d) => d.pulls > 0).slice(0, 8);
  const runById = new Map(runs.map((r) => [r.id, r]));

  // How far each listed run got (full clear, incomplete, ended on a wipe)
  const lists = new Map<string, string[] | null>();
  for (const name of new Set(runs.slice(0, 50).map((r) => r.instance))) lists.set(name, await instanceBossList(name));
  const statusOf = new Map<string, RunStatus>();
  for (const r of runs.slice(0, 50)) statusOf.set(r.id, runStatus(r, summarizeBosses(r, lists.get(r.instance)), lists.get(r.instance) ?? null));

  // Class colours for group members tracked on the site
  const names = new Set<string>();
  for (const r of runs) for (const p of r.data.group) if (p.name) names.add(p.name);
  const { data: tracked } = names.size
    ? await supabase.from("characters").select("id, name, class, level").in("name", [...names].slice(0, 500))
    : { data: [] as { id: string; name: string; class: string | null; level: number | null }[] };
  const byName = new Map((tracked ?? []).map((c) => [String(c.name).toLowerCase(), c]));
  // Records; the top-DPS one counts our characters only
  const records = [...bossRecords(runs, (n) => byName.has(n.toLowerCase())).values()]
    .filter((r) => r.fastest)
    .sort((a, b) => a.boss.localeCompare(b.boss));

  // Level, class and spec per player, worked out from their spells. Runs
  // are newest first, so the first answer found is the latest one.
  const who = new Map<string, PlayerIdentity>();
  for (const r of runs) {
    for (const p of r.data.group) {
      if (!p.name) continue;
      const key = p.name.toLowerCase();
      const id = identify(p);
      const seen = who.get(key) ?? { cls: null, spec: null, level: null };
      who.set(key, {
        cls: seen.cls ?? id.cls,
        spec: seen.spec ?? (seen.cls && id.cls && seen.cls !== id.cls ? null : id.spec),
        level: seen.level ?? id.level,
      });
    }
  }
  const classOf = (name: string) => byName.get(name.toLowerCase())?.class ?? who.get(name.toLowerCase())?.cls ?? null;
  const colorOf = (name: string) => {
    const c = classOf(name);
    return c ? RUN_CLASS_COLORS[c] : undefined;
  };
  // Portrait for players tracked here, the class icon for everyone else
  const iconOf = (name: string, size: number) => {
    const cls = classOf(name);
    const src = characterAvatarUrl(byName.get(name.toLowerCase())?.id);
    if (!src && !cls) return null;
    return <GameIcon src={src} name={cls ? classIcon(cls) : null} label={cls ?? name} size={size} round />;
  };
  const describe = (name: string) => {
    const w = who.get(name.toLowerCase());
    const cls = classOf(name);
    const spec = w?.spec && w.cls === cls ? w.spec : null;
    // The log's number is item level (it has no player level), so the
    // real level shows for players tracked here and item level otherwise
    const lvl = byName.get(name.toLowerCase())?.level;
    const level = lvl ? `Lv ${lvl}` : w?.level ? `iLvl ${w.level}` : null;
    return { level, text: [spec, cls].filter(Boolean).join(" ") };
  };

  // Fastest run per place among the runs that killed the most bosses there,
  // so a short piece of a visit doesn't count as a clear
  // (a side of Stratholme counts by its final boss: fastestClears)
  const fastestList = [...fastestClears(runs).values()].map((f) => f.run).sort((a, b) => a.instance.localeCompare(b.instance));

  // Best single-run DPS and HPS, one entry per player - only characters
  // tracked here (2026-12-03, "we only care about our characters and no
  // randoms")
  type Best = { name: string; value: number; run: Row };
  const bestDps = new Map<string, Best>();
  const bestHps = new Map<string, Best>();
  for (const r of runs) {
    for (const p of r.data.group) {
      if (!p.name || p.active < MIN_ACTIVE_SECONDS) continue;
      const key = p.name.toLowerCase();
      if (!byName.has(key)) continue;
      if (p.dps > (bestDps.get(key)?.value ?? 0)) bestDps.set(key, { name: p.name, value: p.dps, run: r });
      // A few HPS from bandages and self-heals isn't healing
      if (p.hps >= MIN_HPS && p.hps > (bestHps.get(key)?.value ?? 0)) bestHps.set(key, { name: p.name, value: p.hps, run: r });
    }
  }
  const topDps = [...bestDps.values()].sort((a, b) => b.value - a.value).slice(0, 10);
  const topHps = [...bestHps.values()].sort((a, b) => b.value - a.value).slice(0, 10);

  const runLink = (r: Row) => `/character/${r.character_id}/runs/${r.id}`;

  // Instances run, by character (2026-12-03, "ideally there would be a list
  // of all the instances ever ran ... categorised by characters"): one row
  // per tracked character who was in any of these runs (whoever logged
  // it), one column per place. A cell is their runs there, their best
  // result and their fastest time among their best-result runs.
  type Cell = { runs: Row[]; best: number; total: number | null; fastest: number | null; cleared?: boolean };
  const grid = new Map<string, Map<string, Cell>>();
  // How many bosses a place has: Wowhead's guide, else Forever Logs'
  // encounter list - the new raids (Hyjal Summit, Barrow Deeps) only have
  // the latter (2026-12-10)
  const bossTotals = new Map<string, number | null>();
  await Promise.all(
    [...new Set(runs.map((r) => placeName(r.instance)))].map(async (place) => {
      bossTotals.set(place, dungeonBossList(place)?.length ?? (await instanceBossList(place))?.length ?? null);
    })
  );
  for (const r of runs) {
    const place = placeName(r.instance);
    const killed = summarizeBosses(r).filter((b) => b.killed).length;
    for (const p of r.data.group) {
      const c = p.name ? byName.get(p.name.toLowerCase()) : undefined;
      if (!c) continue;
      const row = grid.get(c.id) ?? new Map<string, Cell>();
      const cell = row.get(place) ?? { runs: [], best: 0, total: bossTotals.get(place) ?? null, fastest: null };
      cell.runs.push(r);
      const cleared = wingCleared(r.instance, r.data.bosses);
      if (cleared !== null) {
        cell.best = Math.max(cell.best, killed);
        if (cleared) {
          cell.cleared = true;
          if (cell.fastest == null || r.duration_s < cell.fastest) cell.fastest = r.duration_s;
        }
      } else if (killed > cell.best) {
        cell.best = killed;
        cell.fastest = killed > 0 ? r.duration_s : null;
      } else if (killed === cell.best && killed > 0 && (cell.fastest == null || r.duration_s < cell.fastest)) {
        cell.fastest = r.duration_s;
      }
      row.set(place, cell);
      grid.set(c.id, row);
    }
  }
  const gridRows = [...grid.entries()]
    .map(([cid, row]) => ({ c: [...byName.values()].find((x) => x.id === cid)!, row, n: [...row.values()].reduce((a, x) => a + x.runs.length, 0) }))
    .sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name));

  const topList = (title: string, unit: string, rows: Best[]) => (
    <section className="rounded bg-neutral-800 p-4">
      <h2 className="font-bold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">Nothing yet.</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-1">
          {rows.map((b, i) => (
            <li key={`${b.name}-${i}`}>
              <Link
                href={runLink(b.run)}
                className="flex items-center justify-between gap-2 rounded bg-neutral-900/40 px-2 py-1.5 text-sm hover:bg-neutral-700/50"
              >
                <span className="flex min-w-0 items-center">
                  <span className="mr-2 w-4 shrink-0 text-right text-xs text-gray-500">{i + 1}</span>
                  <span className="mr-2 inline-flex w-7 shrink-0">{iconOf(b.name, 28)}</span>
                  <span className="min-w-0">
                    <span className="block truncate">
                      <span className="font-semibold" style={{ color: colorOf(b.name) }}>
                        {b.name}
                      </span>
                      {describe(b.name).level !== null && (
                        <span className="ml-1.5 text-xs text-gray-400 tabular-nums">{describe(b.name).level}</span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-gray-500">
                      {[describe(b.name).text, instance ? null : b.run.instance].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatAmount(b.value)} <span className="text-xs text-gray-400">{unit}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <Link href={`/runs?tab=${tab}`} className="text-sm text-blue-400 hover:underline">
        ← Recent runs
      </Link>
      <h1 className="mt-1 text-2xl font-bold">Leaderboards &amp; records</h1>
      <p className="mt-1 text-sm text-gray-400">
        Runs come from the game&apos;s combat log: the tracker addon turns <code>/combatlog</code> on inside instances and
        the tray app uploads dungeons about 10 minutes after you leave, and raids after an hour.
        {tab === "raids" ? " Raid rankings come from Warcraft Logs Forever." : " Dungeons have no parses."}
      </p>

      <KindTabs tab={tab} href={(t) => tabLink(t)} />

      {/* Warcraft Logs in one dropdown (2026-12-11, "put the wow logs
          under one big wowlogs tab ... part of a drop down"): open when a
          filter or boss of it is in the link */}
      {tab === "raids" && (
        <details
          open={["zone", "boss", "role", "cls", "region", "ruleset", "metric"].some((k) => (sp as Record<string, string | undefined>)[k])}
          className="group mt-4 rounded bg-neutral-800"
        >
          <summary className="flex cursor-pointer items-center gap-2 p-4 font-bold">
            Warcraft Logs
            <span className="text-xs font-normal text-gray-400">All Stars, every boss&apos;s top players and our characters&apos; parses</span>
            <span className="ml-auto text-gray-400 transition group-open:rotate-180">▾</span>
          </summary>
          <div className="px-2 pb-2 md:px-4 md:pb-4">
            <RaidZoneBoard sp={sp} base="/runs?view=leaderboards&tab=raids" />
            <WclBoard zoneId={zoneId} metric={metric} base="/runs?view=leaderboards&tab=raids" />
          </div>
        </details>
      )}

      {/* Places as art tiles (2026-12-03, "replicate like this with the art
          ... more condensed"): the Dungeon Journal picture behind each name,
          a plain dark tile for Forever's own instances that have none */}
      <nav className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[["", places.reduce((a, [, n]) => a + n, 0)] as [string, number], ...places].map(([name, count]) => {
          const on = name ? instance === name : !instance;
          return (
            <Link
              key={name || "all"}
              href={tabLink(tab, name || undefined)}
              className={`instance-tile ${on ? "on" : ""}`}
              style={name ? { backgroundImage: tileArt(name) } : undefined}
            >
              <span className="instance-tile-name">{name || "All places"}</span>
              <span className="instance-tile-count">
                {count} {count === 1 ? "run" : "runs"}
              </span>
            </Link>
          );
        })}
      </nav>

      {runs.length === 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          {tab === "raids"
            ? "No raid runs logged yet. Raid with the tray app open and it shows up here."
            : "No runs yet. Run a dungeon with tray app 2.2.66 or newer and tracker addon 1.9.24 or newer, and it shows up here."}
        </section>
      ) : (
        <>
          {tab === "raids" ? (
            // Who was in each raid and how they did, by role (2026-12-11,
            // "the raids should also list the other people he did it with
            // ... tanks, healers, dps how they performed")
            <section className="mt-4 rounded bg-neutral-800 p-2 md:p-4">
              <h2 className="px-2 font-bold md:px-0">Raid groups</h2>
              <p className="px-2 text-xs text-gray-500 md:px-0">Everyone in each raid, by role, with their damage or healing over the whole run. Open the run for each boss.</p>
              <div className="mt-2 space-y-2">
                {runs.slice(0, 10).map((r, i) => {
                  const { roles } = groupRoles(r.data.group, r.data.addon, classOf);
                  const st = statusOf.get(r.id);
                  const players = r.data.group.filter((p) => p.name);
                  return (
                    <details key={r.id} open={i === 0} className="rounded bg-neutral-900/40">
                      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-2 text-sm">
                        <span className="font-semibold">{r.instance}</span>
                        <span className="text-xs text-gray-400">
                          <LocalTime iso={r.started_at} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} /> · {formatDuration(r.duration_s)} ·{" "}
                          {players.length} players · {r.deaths} deaths
                        </span>
                        {st ? (
                          <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[st.kind]}`}>
                            {st.kind === "full" ? `Full clear · ${st.killed}` : `${st.kind === "wipe" ? "Wiped" : "Incomplete"} · ${st.killed}${st.total ? `/${st.total}` : ""}`}
                          </span>
                        ) : null}
                        <Link href={runLink(r)} className="ml-auto text-xs text-blue-400 hover:underline">
                          Full breakdown →
                        </Link>
                      </summary>
                      <div className="grid gap-3 border-t border-neutral-700 p-2 md:grid-cols-3">
                        {(["tank", "healer", "dps"] as Role[]).map((role) => {
                          const heals = role === "healer";
                          const inRole = players
                            .filter((p) => (roles.get(p.name.toLowerCase()) ?? "dps") === role)
                            .sort((a, b) => (heals ? b.healing - a.healing : b.damage - a.damage));
                          const top = Math.max(1, ...inRole.map((p) => (heals ? p.healing : p.damage)));
                          return (
                            <div key={role}>
                              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase text-gray-400">
                                <RoleIcon role={role} size={14} />
                                {ROLE_LABEL[role]}
                                {role === "dps" ? "" : "s"} ({inRole.length})
                              </p>
                              {inRole.length === 0 ? (
                                <p className="text-xs text-gray-500">None</p>
                              ) : (
                                <ul className="space-y-1">
                                  {inRole.map((p) => {
                                    const amount = heals ? p.healing : p.damage;
                                    const tc = byName.get(p.name.toLowerCase());
                                    const name = (
                                      <span className="truncate font-semibold" style={{ color: colorOf(p.name) }}>
                                        {p.name}
                                      </span>
                                    );
                                    return (
                                      <li key={p.name} className="relative overflow-hidden rounded bg-neutral-800 px-2 py-1 text-sm">
                                        <span className="absolute inset-y-0 left-0 opacity-20" style={{ width: `${(amount / top) * 100}%`, background: colorOf(p.name) ?? "#888" }} />
                                        <span className="relative flex items-center gap-2">
                                          <span className="inline-flex w-5 shrink-0">{iconOf(p.name, 20)}</span>
                                          <span className="min-w-0 flex-1">
                                            <span className="block truncate">
                                              {tc ? (
                                                <Link href={`/character/${tc.id}`} className="hover:underline">
                                                  {name}
                                                </Link>
                                              ) : (
                                                name
                                              )}
                                            </span>
                                            <span className="block truncate text-xs text-gray-500">{describe(p.name).text || "Unknown class"}</span>
                                          </span>
                                          <span className="shrink-0 text-right tabular-nums">
                                            {formatAmount(heals ? p.hps : p.dps)} <span className="text-xs text-gray-400">{heals ? "HPS" : "DPS"}</span>
                                            <span className="block text-xs text-gray-500">{formatAmount(amount)}</span>
                                          </span>
                                        </span>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="mt-4 rounded bg-neutral-800 p-2 md:p-4">
            <h2 className="px-2 font-bold md:px-0">Instances run</h2>
            <p className="px-2 text-xs text-gray-500 md:px-0">Every run each of our characters was in. Open one to see where they&apos;ve been.</p>
            {gridRows.length === 0 ? (
              <p className="mt-2 px-2 text-sm text-gray-500 md:px-0">None of our characters are in these runs.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {gridRows.map(({ c, row, n }) => (
                  <details key={c.id} className="rounded bg-neutral-900/40">
                    <summary className="flex cursor-pointer items-center gap-2 p-2">
                      <GameIcon src={characterAvatarUrl(c.id)} name={c.class ? classIcon(c.class) : null} label={c.name} size={28} round />
                      <span className="font-semibold" style={{ color: c.class ? RUN_CLASS_COLORS[c.class] : undefined }}>{c.name}</span>
                      {c.level ? <span className="text-xs text-gray-500">Lv {c.level}</span> : null}
                      <span className="ml-auto text-xs tabular-nums text-gray-400">
                        {n} {n === 1 ? "run" : "runs"} · {row.size} {row.size === 1 ? "place" : "places"}
                      </span>
                    </summary>
                    <div className="border-t border-neutral-700 p-2">
                      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {[...row.entries()].sort((a, b) => b[1].runs.length - a[1].runs.length || a[0].localeCompare(b[0])).map(([pl, cell]) => {
                          const full = cell.cleared || (cell.total != null && cell.best >= cell.total);
                          return (
                            <li key={pl} className="rounded bg-neutral-800 p-2 text-sm">
                              <Link href={`/character/${c.id}/runs?tab=${tab}&instance=${encodeURIComponent(pl)}`} className="font-semibold hover:underline">
                                {pl}
                              </Link>
                              <span className="block text-xs text-gray-400">
                                {cell.runs.length} {cell.runs.length === 1 ? "run" : "runs"} ·{" "}
                                <span className={full ? "text-green-400" : undefined}>
                                  {full ? (cell.cleared ? `✓ Cleared, best ${cell.best}/${cell.total} bosses` : "✓ Full clear") : cell.total ? `best ${cell.best}/${cell.total} bosses` : `best ${cell.best} ${cell.best === 1 ? "boss" : "bosses"}`}
                                </span>
                                {cell.fastest != null ? ` · fastest ${formatDuration(cell.fastest)}` : ""}
                              </span>
                              <ul className="mt-1 text-xs text-gray-500">
                                {cell.runs.slice(0, 5).map((r) => (
                                  <li key={r.id}>
                                    <Link href={runLink(r)} className="hover:underline">{when(r.started_at)} · {formatDuration(r.duration_s)}</Link>
                                  </li>
                                ))}
                              </ul>
                            </li>
                          );
                        })}
                      </ul>
                      <Link href={`/character/${c.id}/runs?tab=${tab}`} className="mt-2 inline-block text-xs text-blue-400 hover:underline">
                        {c.name}&apos;s full history →
                      </Link>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Fastest clears</h2>
              {fastestList.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">No boss kills logged yet.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-1">
                  {fastestList.map((r) => (
                    <li key={r.instance}>
                      <Link
                        href={runLink(r)}
                        className="flex items-baseline justify-between gap-2 rounded bg-neutral-900/40 px-2 py-1.5 text-sm hover:bg-neutral-700/50"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-semibold">{r.instance}</span>
                          <span className="ml-2 text-xs text-gray-500">
                            {r.characters?.name ?? "?"} · {when(r.started_at)}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">{formatDuration(r.duration_s)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {topList("Top damage (best run)", "DPS", topDps)}
            {topList("Top healing (best run)", "HPS", topHps)}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Toughest bosses</h2>
              <p className="text-xs text-gray-500">Most wipes across everyone&apos;s runs{instance ? ` in ${instance}` : ""}.</p>
              {danger.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">No boss pulls yet.</p>
              ) : (
                <ol className="mt-3 flex flex-col gap-1.5">
                  {danger.map((d) => (
                    <li key={`${d.instance}|${d.boss}`} className="flex items-center gap-3 rounded bg-neutral-900/40 p-1.5 text-sm">
                      <a href={bossUrl(d.instance, d.boss)} target="_blank" rel="noreferrer" title="Open on Wowhead">
                        <BossPortrait name={d.boss} fallback={bossEntry(d.instance, d.boss)?.image} />
                      </a>
                      <div className="min-w-0 flex-1">
                        <a href={bossUrl(d.instance, d.boss)} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:underline">
                          {d.boss}
                        </a>
                        <div className="truncate text-xs text-gray-500">{d.instance}</div>
                      </div>
                      <div className="shrink-0 text-right text-xs tabular-nums">
                        <div className={d.wipes ? "text-red-300" : "text-gray-400"}>
                          {d.wipes} {d.wipes === 1 ? "wipe" : "wipes"}
                          {d.fullWipes ? ` (${d.fullWipes} full)` : ""}
                        </div>
                        <div className="text-gray-500">
                          {d.kills}/{d.pulls} pulls killed · {d.deaths}☠
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Boss records</h2>
              <p className="text-xs text-gray-500">Fastest kill and best single-player DPS on each boss.</p>
              {records.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">No boss kills yet.</p>
              ) : (
                <ul className="mt-3 flex max-h-[26rem] flex-col gap-1 overflow-y-auto pr-1">
                  {records.map((r) => {
                    const run = r.fastest ? runById.get(r.fastest.runId) : undefined;
                    return (
                      <li key={r.boss} className="flex items-center justify-between gap-2 rounded bg-neutral-900/40 px-2 py-1.5 text-sm">
                        <a
                          href={bossUrl(run?.instance ?? "", r.boss)}
                          target="_blank"
                          rel="noreferrer"
                          className="min-w-0 truncate font-semibold hover:underline"
                        >
                          {r.boss}
                        </a>
                        <span className="shrink-0 text-xs tabular-nums text-gray-300">
                          {run ? (
                            <Link href={runLink(run)} className="hover:underline">
                              {formatDuration(r.fastest!.duration)}
                            </Link>
                          ) : (
                            formatDuration(r.fastest!.duration)
                          )}
                          {r.topDps ? (
                            <>
                              {" · "}
                              <span style={{ color: colorOf(r.topDps.player) }}>{r.topDps.player}</span>{" "}
                              {formatAmount(r.topDps.dps)} DPS
                            </>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          <section className="mt-4 overflow-x-auto rounded bg-neutral-800 p-2 md:p-4">
            <h2 className="px-2 font-bold md:px-0">Latest runs</h2>
            <table className="mt-2 w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs uppercase text-gray-400">
                <tr>
                  <th className="p-2">When</th>
                  <th className="p-2">Where</th>
                  <th className="p-2">Logged by</th>
                  <th className="p-2 text-right">Time</th>
                  <th className="p-2 text-right">Bosses</th>
                  <th className="p-2 text-right">Deaths</th>
                  <th className="p-2">Top damage</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 50).map((r) => {
                  // Top damage among our characters in the group
                  const top = r.data.group.find((p) => p.name && byName.has(p.name.toLowerCase()));
                  return (
                    <RowLink key={r.id} href={runLink(r)} className="border-t border-neutral-700 hover:bg-neutral-700/40">
                      <td className="whitespace-nowrap p-2 text-gray-400">
                        <LocalTime iso={r.started_at} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />
                      </td>
                      <td className="p-2">
                        <Link href={runLink(r)} className="font-semibold hover:underline">
                          {r.instance}
                        </Link>
                        <span className="ml-2 text-xs text-gray-500">
                          {isRaid(r) ? "Raid" : "Dungeon"} · {r.group_size}
                        </span>
                      </td>
                      <td className="p-2">
                        <Link
                          href={`/character/${r.character_id}`}
                          className="inline-flex items-center gap-1.5 hover:underline"
                          style={{ color: r.characters?.class ? RUN_CLASS_COLORS[r.characters.class] : undefined }}
                        >
                          <GameIcon
                            src={characterAvatarUrl(r.character_id)}
                            name={r.characters?.class ? classIcon(r.characters.class) : null}
                            label={r.characters?.class ?? "Character"}
                            size={20}
                            round
                          />
                          {r.characters?.name ?? "?"}
                        </Link>
                        {r.alsoLoggedBy.length ? (
                          <span className="block text-xs text-gray-500">
                            also logged by {r.alsoLoggedBy.map((o) => o.characters?.name ?? "?").join(", ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="p-2 text-right tabular-nums">{formatDuration(r.duration_s)}</td>
                      <td className="p-2 text-right">
                        {(() => {
                          const st = statusOf.get(r.id);
                          return st ? (
                            <span
                              className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[st.kind]}`}
                              title={st.missing.length ? `Not killed: ${st.missing.join(", ")}` : undefined}
                            >
                              {st.kind === "full"
                                ? `Full clear · ${st.killed}`
                                : st.total
                                  ? `${st.kind === "wipe" ? "Wiped" : "Incomplete"} · ${st.killed}/${st.total}`
                                  : st.kind === "wipe"
                                    ? `Wiped · ${st.killed}`
                                    : String(st.killed)}
                            </span>
                          ) : (
                            r.bosses_killed
                          );
                        })()}
                      </td>
                      <td className="p-2 text-right tabular-nums">{r.deaths}</td>
                      <td className="p-2 text-gray-300">
                        {top ? (
                          <>
                            {(() => {
                              const tc = byName.get(top.name.toLowerCase());
                              return tc ? (
                                <Link href={`/character/${tc.id}`} className="hover:underline" style={{ color: colorOf(top.name) }}>
                                  {top.name}
                                </Link>
                              ) : (
                                <span style={{ color: colorOf(top.name) }}>{top.name}</span>
                              );
                            })()}{" "}
                            · {formatAmount(top.damage)}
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
    </main>
  );
}

// The instance tile's picture: the Dungeon Journal button when the game
// has one, over the Wowhead Forever guide's header (Forever's own dungeons
// only have that), over a plain gradient
function tileArt(name: string) {
  const header = dungeonHeaderUrl(name);
  return [`url("${instanceArtUrl(name)}")`, header ? `url("${header}")` : null, "linear-gradient(135deg, #3a2a17, #15110b)"]
    .filter(Boolean)
    .join(", ");
}
