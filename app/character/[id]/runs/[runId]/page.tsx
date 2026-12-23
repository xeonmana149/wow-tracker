import LocalTime from "../../../../LocalTime";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabase } from "../../../../../lib/supabase";
import { cachedRuns } from "../../../../../lib/runCache";
import {
  environmentDeath,
  isRaid,
  joinSplitRuns,
  placeZones,
  mergeSameRuns,
  formatAmount,
  formatDuration,
  RUN_CLASS_COLORS,
  type RunPlayer,
  type RunRow,
  type RunSpell,
} from "../../../../../lib/runs";
import { instanceBossList, parseColor } from "../../../../../lib/foreverLogs";
import { nameKey, runVsTop, runWclParses, type WclParse } from "../../../../../lib/wclRaids";
import WclReportBox from "./WclReportBox";
import { WCL_URL } from "../../../../../lib/warcraftLogs";
import { STATUS_STYLE, runStatus, summarizeBosses, timeSplit } from "../../../../../lib/runBosses";
import { bossRecordFor, bossRecords, fastestClears } from "../../../../../lib/runRecords";
import { dropChances, mergeSessions, type AddonGot, type AddonRoll } from "../../../../../lib/runAddon";
import { findRun, reviewRuns } from "../../../../../lib/runReview";
import { copperToParts } from "../../../../../lib/money";
import BossPortrait from "../../../../runs/BossPortrait";
import { bossEntry, bossName, bossUrl, dungeonBossList, sameBoss } from "../../../../../lib/foreverDungeons";
import { identify, type PlayerIdentity } from "../../../../../lib/runClass";
import { ROLE_LABEL, ROLE_ORDER, groupRoles, type Role } from "../../../../../lib/runRole";
import { characterAvatarUrl, classIcon } from "../../../../../lib/icons";
import GameIcon from "../../../../GameIcon";
import RoleIcon from "../../../../runs/RoleIcon";
import Script from "next/script";
import { fixedSpellIcon, itemIconUrls, spellIconUrls } from "../../../../../lib/spellIcons";

// One dungeon or raid run (2026-12-03): the group's damage, healing and
// damage taken with per-spell detail, each boss, and every death with what
// killed them. Built from the combat log by the tray app.
export const dynamic = "force-dynamic";

// A tracked character's id (for the link), plus class, spec and level -
// the class from the site when tracked, else worked out from their spells
// level is the character's from the site; ilvl is the combat log's number,
// which is item level (the log has no player level)
type Tracked = { id: string | null; class: string | null; spec: string | null; level: number | null; ilvl: number | null; role: Role | null };

// Item quality colours (0 poor .. 5 legendary)
const Q_COLOR = ["#9d9d9d", "#ffffff", "#1eff00", "#0070dd", "#a335ee", "#ff8000"];

// An item from the loot log: its icon, and its name linking to Wowhead's
// Forever page (which gives the hover tooltip)
function ItemName({ item, id, q, icons }: { item: string; id: number | null; q: number | null; icons: Map<number, string> }) {
  const style = { color: Q_COLOR[q ?? 1] ?? "#ffffff" };
  const icon = id ? icons.get(id) : undefined;
  return id ? (
    <a
      href={`https://www.wowhead.com/forever/item=${id}`}
      data-wowhead={`item=${id}&domain=forever`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-baseline gap-1 hover:underline"
      style={style}
    >
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" width={14} height={14} loading="lazy" className="self-center rounded-sm border border-neutral-700" />
      ) : null}
      [{item}]
    </a>
  ) : (
    <span style={style}>[{item}]</span>
  );
}

const PICK_LABEL: Record<string, string> = { need: "Need", greed: "Greed", de: "Disenchant", pass: "Pass" };

const PICK_RANK: Record<string, number> = { need: 0, greed: 1, de: 2, pass: 3 };

// Everyone's pick and number on one roll, best first (need beats greed)
function rollers(r: AddonRoll) {
  return [...new Set([...Object.keys(r.picks), ...Object.keys(r.rolls)])].sort(
    (a, b) =>
      (PICK_RANK[r.picks[a] ?? ""] ?? 4) - (PICK_RANK[r.picks[b] ?? ""] ?? 4) ||
      (r.rolls[b] ?? -1) - (r.rolls[a] ?? -1) ||
      (a === r.winner ? -1 : b === r.winner ? 1 : 0)
  );
}

function RollChips({ r }: { r: AddonRoll }) {
  const players = rollers(r);
  if (!players.length && !r.unnamed?.length) return null;
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {players.map((p) => (
        <span
          key={p}
          className={`rounded px-1.5 py-0.5 ${p === r.winner ? "bg-yellow-900/40 text-yellow-200" : "bg-neutral-900/60 text-gray-400"}`}
        >
          {p}: {PICK_LABEL[r.picks[p] ?? ""] ?? "?"}
          {r.rolls[p] !== undefined ? <span className="font-semibold tabular-nums"> {r.rolls[p]}</span> : null}
        </span>
      ))}
      {r.unnamed?.length ? (
        <span
          className="rounded px-1.5 py-0.5 text-gray-500"
          title="Rolled before addon 1.9.28, which didn't record who rolled each number"
        >
          other rolls: {r.unnamed.map((u) => `${PICK_LABEL[u.pick]} ${u.n}`).join(", ")}
        </span>
      ) : null}
    </div>
  );
}

function RollLine({ r, icons }: { r: AddonRoll; icons: Map<number, string> }) {
  return (
    <div className="text-[11px]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <ItemName item={r.item} id={r.id} q={r.q} icons={icons} />
        <span className="text-gray-400">
          {r.winner ? (
            <>
              won by <span className="font-semibold text-yellow-300">{r.winner}</span>
            </>
          ) : r.allPassed ? (
            "everyone passed"
          ) : (
            "no winner seen"
          )}
        </span>
      </div>
      <RollChips r={r} />
    </div>
  );
}

// The roll an item someone received came from: same item, shortly before
function rollFor(rolls: AddonRoll[], g: AddonGot) {
  return rolls
    .filter((r) => r.item === g.item && g.t - r.t > -120 && g.t - r.t < 3600 && (!r.winner || sameName(r.winner, g.who)))
    .sort((a, b) => Math.abs(g.t - a.t) - Math.abs(g.t - b.t))[0];
}
const sameName = (a: string, b: string) => {
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x === y || x.startsWith(y + " ") || y.startsWith(x + " ");
};

function money(copper: number) {
  const { gold, silver, copper: c } = copperToParts(Math.round(copper));
  return [gold ? `${gold}g` : "", silver ? `${silver}s` : "", !gold && c ? `${c}c` : ""].filter(Boolean).join(" ") || "0";
}

function NameCell({ p, tracked }: { p: RunPlayer; tracked: Map<string, Tracked> }) {
  const t = tracked.get(p.name.toLowerCase());
  const color = t?.class ? RUN_CLASS_COLORS[t.class] : undefined;
  const about = [t?.level ? `Lv ${t.level}` : t?.ilvl ? `iLvl ${t.ilvl}` : null, [t?.spec, t?.class].filter(Boolean).join(" ")].filter(Boolean).join(" ");
  const label = (
    <span className="flex min-w-0 items-center gap-1.5 truncate" title={about || undefined}>
      {t?.role ? <RoleIcon role={t.role} size={15} /> : null}
      <span style={color ? { color } : undefined} className="font-semibold">
        {p.name}
      </span>
      {/* Left out in narrow metric cards, to make room for their Performance button */}
      {about ? <span className="ml-1.5 text-xs font-normal text-gray-400 @max-[30rem]:hidden">{about}</span> : null}
      {p.isLogger ? <span className="ml-1 text-xs font-normal text-gray-500">(logged)</span> : null}
    </span>
  );
  return t?.id ? (
    <Link href={`/character/${t.id}`} className="min-w-0 truncate hover:underline">
      {label}
    </Link>
  ) : (
    label
  );
}

// Damage by where it came from (2026-12-08, "ability/melee/ranged"):
// white swings, ranged auto attacks (shots, wands, throws), pets, the rest
const RANGED_AUTO = /^(auto shot|shoot|throw|shoot bow|shoot gun|shoot crossbow)$/i;
function DamageSplit({ spells }: { spells: RunSpell[] }) {
  const parts = { Melee: 0, Ranged: 0, Abilities: 0, Pet: 0 };
  for (const s of spells) {
    if (s.pet) parts.Pet += s.amount;
    else if (s.name === "Melee") parts.Melee += s.amount;
    else if (RANGED_AUTO.test(s.name)) parts.Ranged += s.amount;
    else parts.Abilities += s.amount;
  }
  const sum = parts.Melee + parts.Ranged + parts.Abilities + parts.Pet;
  if (sum <= 0) return null;
  const shown = (Object.entries(parts) as [string, number][]).filter(([, v]) => v > 0);
  return (
    <p className="px-2 pt-1 text-xs text-gray-400">
      {shown.map(([k, v], i) => (
        <span key={k}>
          {i > 0 ? " · " : ""}
          {k} <span className="tabular-nums text-gray-200">{Math.round((v / sum) * 100)}%</span>
        </span>
      ))}
    </p>
  );
}

function SpellIcon({ s, icons }: { s: RunSpell; icons: Map<number, string> }) {
  const src = (s.id ? icons.get(s.id) : undefined) ?? fixedSpellIcon(s.name);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={16} height={16} loading="lazy" className="h-4 w-4 shrink-0 rounded-sm border border-black/60" />
  ) : (
    <span className="h-4 w-4 shrink-0 rounded-sm border border-neutral-700 bg-neutral-900" />
  );
}

function SpellTable({ spells, total, empty, icons }: { spells: RunSpell[]; total: number; empty?: string; icons: Map<number, string> }) {
  if (spells.length === 0) return <p className="p-2 text-xs text-gray-500">{empty ?? "Nothing recorded."}</p>;
  return (
    <div className="overflow-x-auto">
    <table className="w-full text-xs">
      <thead className="text-left text-gray-500">
        <tr>
          <th className="px-2 py-1">Spell</th>
          <th className="px-2 py-1 text-right">Amount</th>
          <th className="px-2 py-1 text-right">%</th>
          <th className="px-2 py-1 text-right">Hits</th>
          <th className="px-2 py-1 text-right">Crit</th>
          <th className="px-2 py-1 text-right">Biggest</th>
        </tr>
      </thead>
      <tbody>
        {spells.map((s) => (
          <tr key={s.name} className="border-t border-neutral-700/60">
            <td className="px-2 py-1">
              <span className="flex items-center gap-1.5">
                <SpellIcon s={s} icons={icons} />
                {s.id ? (
                  <a
                    href={`https://www.wowhead.com/forever/spell=${s.id}`}
                    data-wowhead={`spell=${s.id}&domain=forever`}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate hover:underline"
                  >
                    {s.name}
                  </a>
                ) : (
                  <span className="truncate">{s.name}</span>
                )}
                {s.pet ? <span className="shrink-0 text-gray-500">({s.pet})</span> : null}
              </span>
            </td>
            <td className="px-2 py-1 text-right tabular-nums">{formatAmount(s.amount)}</td>
            <td className="px-2 py-1 text-right tabular-nums">{total > 0 ? ((s.amount / total) * 100).toFixed(1) : "0"}%</td>
            <td className="px-2 py-1 text-right tabular-nums">{s.hits}</td>
            <td className="px-2 py-1 text-right tabular-nums">{s.hits > 0 ? Math.round((s.crits / s.hits) * 100) : 0}%</td>
            <td className="px-2 py-1 text-right tabular-nums">{formatAmount(s.max)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

type Metric = "damage" | "healing" | "taken";

const METRICS: { key: Metric; title: string; rate: string; spells: (p: RunPlayer) => RunSpell[]; perSec: (p: RunPlayer) => number | null }[] = [
  { key: "damage", title: "Damage done", rate: "DPS", spells: (p) => p.damageSpells, perSec: (p) => p.dps },
  { key: "healing", title: "Healing", rate: "HPS", spells: (p) => p.healingSpells, perSec: (p) => p.hps },
  { key: "taken", title: "Damage taken", rate: "", spells: (p) => p.takenFrom, perSec: () => null },
];

function MetricCard({
  metric,
  group,
  tracked,
  empty,
  icons,
}: {
  metric: (typeof METRICS)[number];
  group: RunPlayer[];
  tracked: Map<string, Tracked>;
  empty?: string;
  icons: Map<number, string>;
}) {
  const rows = [...group].filter((p) => p[metric.key] > 0).sort((a, b) => b[metric.key] - a[metric.key]);
  const max = rows[0]?.[metric.key] ?? 0;
  const total = rows.reduce((s, p) => s + p[metric.key], 0);
  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">{metric.title}</h2>
        <span className="text-xs text-gray-400">{formatAmount(total)} total</span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">None.</p>
      ) : (
        <div className="@container mt-3 flex flex-col gap-1">
          {rows.map((p) => {
            const value = p[metric.key];
            const t = tracked.get(p.name.toLowerCase());
            const color = (t?.class && RUN_CLASS_COLORS[t.class]) || "#8a8a8a";
            const rate = metric.perSec(p);
            return (
              <details key={p.name} className="group rounded bg-neutral-900/40">
                <summary
                  className="relative cursor-pointer list-none overflow-hidden rounded px-2 py-1.5 text-sm ring-amber-400/50 hover:ring-1 group-open:ring-1"
                  title={`Show ${p.name}'s ${metric.key === "taken" ? "damage taken by source" : "spell breakdown"}`}
                >
                  <span
                    className="absolute inset-y-0 left-0 opacity-25"
                    style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, background: color }}
                  />
                  <span className="relative flex items-center justify-between gap-2">
                    <NameCell p={p} tracked={tracked} />
                    <span className="ml-auto whitespace-nowrap tabular-nums text-gray-200">
                      {formatAmount(value)}
                      {/* Narrow cards keep the name instead (2026-12-22) */}
                      {rate != null ? <span className="ml-2 hidden text-gray-400 @[18rem]:inline">{formatAmount(rate)} {metric.rate}</span> : null}
                      <span className="ml-2 hidden text-gray-500 @[16rem]:inline">{total > 0 ? Math.round((value / total) * 100) : 0}%</span>
                    </span>
                    {/* 2026-12-08 ("make it more obvious you can click this"):
                        a Performance button that turns into Hide when open */}
                    <span className="flex shrink-0 items-center gap-1 rounded border border-amber-500/40 bg-black/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200 group-hover:border-amber-300 group-hover:text-amber-100 group-open:bg-amber-500/25">
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 transition-transform group-open:rotate-180" aria-hidden="true">
                        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
                        <path d="M2 10.5V7M6 10.5V2M10 10.5V5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                      {/* The word only where the card has room; narrow cards get the icons */}
                      <span className="hidden @[27rem]:inline @[27rem]:group-open:hidden">{metric.key === "taken" ? "Sources" : "Performance"}</span>
                      <span className="hidden @[27rem]:group-open:inline">Hide</span>
                    </span>
                  </span>
                </summary>
                <div className="px-1 pb-2">
                  {metric.key === "healing" && p.overheal > 0 ? (
                    <p className="px-2 pt-1 text-xs text-gray-500">
                      Overhealing {formatAmount(p.overheal)} ({Math.round((p.overheal / (p.overheal + p.healing)) * 100)}% of all healing cast)
                    </p>
                  ) : null}
                  {metric.key === "damage" ? <DamageSplit spells={metric.spells(p)} /> : null}
                  <SpellTable spells={metric.spells(p)} total={value} empty={empty} icons={icons} />
                </div>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default async function RunPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; runId: string }>;
  searchParams: Promise<{ pull?: string }>;
}) {
  const { id, runId } = await params;
  const { pull: pullParam } = await searchParams;
  // From the in-memory copy of every run (lib/runCache: egress)
  const data = (await cachedRuns((r) => r.id === runId && r.character_id === id, 1))[0] ?? null;
  if (!data) notFound();
  // A run cut into back-to-back pieces is shown whole (joinSplitRuns)
  const near = new Date(Date.parse((data as RunRow).started_at) - 6 * 3600_000).toISOString();
  const later = new Date(Date.parse((data as RunRow).started_at) + 6 * 3600_000).toISOString();
  const nearT = Date.parse(near);
  const laterT = Date.parse(later);
  const pieceRows = await cachedRuns((r) => {
    const t = Date.parse(r.started_at);
    return r.character_id === id && t >= nearT && t <= laterT;
  });
  const run: RunRow = joinSplitRuns((pieceRows ?? [data]) as RunRow[]).find((r) => r.parts.includes(runId)) ?? (data as RunRow);
  const { data: owner } = await supabase.from("characters").select("id, name").eq("id", id).single();

  // Group members who are tracked here get their class colour and a link
  const names = run.data.group.map((p) => p.name).filter(Boolean);
  const { data: trackedRows } = names.length
    ? await supabase.from("characters").select("id, name, class, level, user_id").in("name", names)
    : { data: [] as { id: string; name: string; class: string | null; level: number | null }[] };
  const byName = new Map((trackedRows ?? []).map((c) => [String(c.name).toLowerCase(), c]));
  const tracked = new Map<string, Tracked>();
  for (const p of run.data.group) {
    if (!p.name) continue;
    const t = byName.get(p.name.toLowerCase());
    const w: PlayerIdentity = identify(p);
    const cls = t?.class ?? w.cls;
    tracked.set(p.name.toLowerCase(), { id: t?.id ?? null, class: cls, spec: w.cls === cls ? w.spec : null, level: t?.level ?? null, ilvl: w.level, role: null });
  }
  const { roles, picked, levels } = groupRoles(run.data.group, run.data.addon, (n) => tracked.get(n.toLowerCase())?.class);
  for (const [k, role] of roles) {
    const t = tracked.get(k);
    if (t) t.role = role;
  }
  // The level the addon saw in the run beats the site's (today's) level
  for (const [k, level] of levels) {
    const t = tracked.get(k);
    if (t) t.level = level;
  }
  const lineup = run.data.group
    .filter((p) => p.name && roles.has(p.name.toLowerCase()))
    .sort((a, b) => ROLE_ORDER[roles.get(a.name.toLowerCase())!] - ROLE_ORDER[roles.get(b.name.toLowerCase())!] || b.damage + b.healing - (a.damage + a.healing));

  // Parses for each boss kill, against Forever Logs' numbers
  // Raids only (2026-12-03, "leave parses out of dungeons and only keep it
  // to raids")
  // Real Warcraft Logs Forever parses, for kills someone also uploaded
  // there (2026-12-11, "the parses here should be the wow forever logs")
  // The report pasted on the run and the Warcraft Logs accounts of the
  // group's site users (sql/wcl-links.sql; none until that has run)
  const memberIds = [...new Set((trackedRows ?? []).map((c) => (c as { user_id?: string }).user_id).filter(Boolean) as string[])];
  const { data: reportRow } = await supabase.from("instance_runs").select("wcl_report").eq("id", runId).maybeSingle();
  const wclReport = (reportRow as { wcl_report?: string | null } | null)?.wcl_report ?? null;
  const { data: wclUsers } = memberIds.length ? await supabase.from("profiles").select("wcl_user_id").in("id", memberIds) : { data: [] };
  const wclUserIds = ((wclUsers ?? []) as { wcl_user_id?: number | null }[]).map((u) => u.wcl_user_id).filter((n): n is number => !!n);
  const bossParses = isRaid(run) ? await runWclParses(run, { report: wclReport, wclUserIds, memberIds }) : [];
  const parseOf = new Map<string, WclParse>();
  for (const bp of bossParses) for (const p of bp.parses) parseOf.set(`${bp.index}:${nameKey(p.player)}`, p);
  const reportOf = new Map(bossParses.map((bp) => [bp.index, bp.url]));
  // Kills Warcraft Logs doesn't have get a "vs top" score instead: a share
  // of the best of that spec in its top 100 there (lib/wclRaids runVsTop)
  const parsedBosses = new Set(bossParses.map((bp) => bp.index));
  const vsTop = isRaid(run)
    ? await runVsTop(
        { ...run, data: { ...run.data, bosses: run.data.bosses.map((b, i) => (parsedBosses.has(i) ? { ...b, kill: false } : b)) } },
        (n) => {
          const t = tracked.get(n.toLowerCase());
          return t ? { cls: t.class, spec: t.spec, healer: t.role === "healer" } : null;
        }
      )
    : new Map<string, never>();

  const flBosses = await instanceBossList(run.instance);
  const bossSummaries = summarizeBosses(run, flBosses);
  const status = runStatus(run, bossSummaries, flBosses);
  // Every boss of the place in order, fought or not (2026-12-04, "include
  // all bosses in order even the ones we didnt killed"); pulls of bosses
  // missing from the list go where they happened
  const knownBosses = dungeonBossList(run.instance) ?? flBosses ?? [];
  const bossRows: ({ kind: "fought"; s: (typeof bossSummaries)[number] } | { kind: "unfought"; name: string })[] = [];
  const placed = new Set<(typeof bossSummaries)[number]>();
  for (const name of knownBosses) {
    const s = bossSummaries.find((b) => !placed.has(b) && sameBoss(name, b.name));
    if (s) {
      placed.add(s);
      bossRows.push({ kind: "fought", s });
    } else bossRows.push({ kind: "unfought", name });
  }
  for (const s of bossSummaries) {
    if (placed.has(s)) continue;
    const after = bossRows.findLastIndex((r) => r.kind === "fought" && r.s.attempts[0].start <= s.attempts[0].start);
    bossRows.splice(after + 1, 0, { kind: "fought", s });
  }
  const split = timeSplit(run);

  // Records at this place, to mark the ones this run holds
  const samePlace = new Set([...placeZones(run.instance), (data as unknown as RunRow).instance]);
  const placeRows = await cachedRuns((r) => samePlace.has(r.instance), 500);
  const placeRuns = mergeSameRuns(joinSplitRuns((placeRows ?? []) as unknown as RunRow[]));
  // The top-DPS record counts our characters only
  const { data: ours } = await supabase.from("characters").select("name");
  const ourNames = new Set((ours ?? []).map((c) => String(c.name).toLowerCase()));
  const records = bossRecords(placeRuns, (n) => ourNames.has(n.toLowerCase()));
  const fastestHere = fastestClears(placeRuns).get(run.instance);
  // Only a record when another run here got as far
  // Loot comes from the shared list, where each run has only its own drops
  const reviewed = await reviewRuns();
  const loot = mergeSessions(findRun(reviewed, runId)?.data.addon ?? run.data.addon);
  const chances = dropChances(reviewed.filter((r) => r.instance === run.instance));
  const hasAddon = !!run.data.addon && Object.keys(run.data.addon).length > 0;
  const isFastestClear =
    fastestHere?.run.id === run.id && fastestHere.clears > 1;
  const start = new Date(run.started_at).getTime() / 1000;
  // The damage, healing and taken cards for the whole run or one boss pull
  // (2026-12-08, "for the whole run or each boss"): ?pull=<index> picks a
  // pull from run.data.bosses. A pull's spell lists are its own (tray
  // 2.2.85+); older runs only have each player's pull totals.
  const pulls = run.data.bosses ?? [];
  const pullIndex = pullParam !== undefined && /^\d+$/.test(pullParam) && pulls[Number(pullParam)] ? Number(pullParam) : null;
  const pull = pullIndex === null ? null : pulls[pullIndex];
  const scopeGroup: RunPlayer[] = pull
    ? pull.players.map((bp) => {
        const whole = run.data.group.find((g) => g.name === bp.name);
        const seconds = Math.max(1, pull.duration);
        return {
          ...(whole ?? { interrupts: 0, dispels: 0, active: 0 }),
          name: bp.name,
          isLogger: whole?.isLogger,
          damage: bp.damage,
          healing: bp.healing,
          overheal: 0,
          taken: bp.taken,
          deaths: bp.deaths,
          active: seconds,
          dps: Math.round(bp.damage / seconds),
          hps: Math.round(bp.healing / seconds),
          damageSpells: bp.damageSpells ?? [],
          healingSpells: bp.healingSpells ?? [],
          takenFrom: bp.takenFrom ?? [],
        } as RunPlayer;
      })
    : run.data.group;
  const pullHasSpells = !!pull?.players.some((p) => p.damageSpells || p.healingSpells || p.takenFrom);
  // Icons for every spell either scope can show
  const spellIds: number[] = [];
  for (const p of [...run.data.group, ...pulls.flatMap((b) => b.players)])
    for (const list of [p.damageSpells, p.healingSpells, p.takenFrom]) for (const sp of list ?? []) if (sp.id) spellIds.push(sp.id);
  const icons = await spellIconUrls(spellIds);
  // and every item in the loot log
  const itemIcons = await itemIconUrls(
    [...loot.drops, ...loot.rolls, ...loot.got].map((x) => x.id).filter((id): id is number => !!id)
  );
  const interrupts = run.data.group.reduce((s, p) => s + p.interrupts, 0);
  const dispels = run.data.group.reduce((s, p) => s + p.dispels, 0);

  return (
    <main className="mx-auto max-w-[1300px] p-4 md:p-6">
      <Link href={`/character/${id}/runs?tab=${isRaid(run) ? "raids" : "dungeons"}`} className="text-sm text-gray-400">
        ← {owner?.name ?? "Character"}&apos;s performance
      </Link>
      <header className="mt-2 rounded bg-neutral-800 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{run.instance}</h1>
          <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status.kind]}`}>{status.label}</span>
          {isFastestClear ? (
            <span className="rounded border border-yellow-500/70 bg-yellow-900/30 px-2 py-0.5 text-xs font-semibold text-yellow-300">
              ★ Fastest clear here
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-gray-400">
          {isRaid(run) ? "Raid" : "Dungeon"} ·{" "}
          <LocalTime iso={run.started_at} opts={{ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ["Time", formatDuration(run.duration_s)],
            ["Bosses killed", status.total ? `${status.killed} / ${status.total}` : String(status.killed)],
            ["Enemies killed", String(run.kills)],
            ["Deaths", String(run.deaths)],
            ["On bosses", `${formatDuration(split.bossTime)} · ${Math.round((split.bossTime / Math.max(1, run.duration_s)) * 100)}%`],
            ["Trash & travel", formatDuration(split.otherTime)],
            ["First pull", split.firstPull === null ? "-" : `${formatDuration(split.firstPull)} in`],
            ["Interrupts", String(interrupts)],
            ["Group", `${run.group_size} ${run.group_size === 1 ? "player" : "players"}`],
          ].map(([label, value]) => (
            <div key={label} className="rounded bg-neutral-900/50 p-2">
              <dt className="text-xs uppercase text-gray-400">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {dispels > 0 ? <p className="mt-2 text-xs text-gray-500">{dispels} dispels.</p> : null}
        {status.missing.length > 0 ? (
          <p className="mt-2 text-xs text-gray-400">Not killed: {status.missing.join(", ")}.</p>
        ) : null}
      </header>

      {lineup.length > 0 ? (
        <section className="mt-4 rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Group roles</h2>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
            {(["tank", "healer", "dps"] as Role[]).map((role) => {
              const inRole = lineup.filter((p) => roles.get(p.name.toLowerCase()) === role);
              if (inRole.length === 0) return null;
              return (
                <div key={role} className="min-w-0">
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase text-gray-400">
                    <RoleIcon role={role} size={14} />
                    {ROLE_LABEL[role]}
                    {inRole.length > 1 ? (role === "dps" ? "" : "s") : ""}
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {inRole.map((p) => {
                      const t = tracked.get(p.name.toLowerCase());
                      const color = t?.class ? RUN_CLASS_COLORS[t.class] : undefined;
                      const chip = (
                        <span className="flex items-center gap-2 rounded bg-neutral-900/60 py-1 pl-1 pr-2.5 text-sm">
                          <span className="relative inline-flex">
                            <GameIcon
                              src={characterAvatarUrl(t?.id ?? undefined)}
                              name={t?.class ? classIcon(t.class) : null}
                              label={t?.class ?? p.name}
                              size={34}
                              round
                            />
                            <RoleIcon role={role} size={17} className="absolute -left-1 -top-1" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold" style={color ? { color } : undefined}>
                              {p.name}
                            </span>
                            <span className="block truncate text-xs text-gray-400">
                              {t?.level ? <span className="text-gray-300">Lv {t.level} </span> : null}
                              {[t?.spec, t?.class].filter(Boolean).join(" ") || "Unknown class"}
                              {!t?.level && t?.ilvl ? <span className="text-gray-500"> · iLvl {t.ilvl}</span> : null}
                            </span>
                          </span>
                        </span>
                      );
                      return (
                        <li key={p.name}>
                          {t?.id ? (
                            <Link href={`/character/${t.id}`} className="block hover:brightness-125">
                              {chip}
                            </Link>
                          ) : (
                            chip
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {picked.size === lineup.length
              ? "The roles everyone picked in game."
              : picked.size > 0
                ? "Roles picked in game where the addon saw them; the rest filled in from the log."
                : isRaid(run)
                  ? "Filled in from the log: the addon didn't see what anyone picked in this run (it records picks from 1.9.27)."
                  : "Filled in from the log, as one tank, one healer and three damage: this run is from before the addon recorded the roles picked in game (1.9.27). Levels come from the addon from 1.9.28; until then tracked characters show today's level, others their item level."}
          </p>
        </section>
      ) : null}

      {pulls.length > 0 ? (
        <nav id="performance" className="mt-4 flex scroll-mt-4 flex-wrap gap-1.5 text-sm">
          {[{ label: "Whole run", index: null as number | null, kill: true }, ...pulls.map((b, i) => ({ label: b.name, index: i, kill: b.kill }))].map(
            (tab) => {
              const active = tab.index === pullIndex;
              const pullsOfBoss = tab.index === null ? [] : pulls.filter((b) => b.name === tab.label);
              const attempt = tab.index === null || pullsOfBoss.length < 2 ? null : pullsOfBoss.indexOf(pulls[tab.index]) + 1;
              return (
                <Link
                  key={tab.index ?? "all"}
                  href={`/character/${id}/runs/${runId}${tab.index === null ? "" : `?pull=${tab.index}`}#performance`}
                  scroll={false}
                  className={`rounded px-2.5 py-1 ${
                    active ? "bg-yellow-900/40 font-semibold text-yellow-200" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"
                  }`}
                >
                  {tab.label}
                  {attempt ? <span className="ml-1 text-xs text-gray-400">#{attempt}</span> : null}
                  {tab.index !== null && !tab.kill ? <span className="ml-1 text-xs text-red-300">wipe</span> : null}
                  {tab.index !== null ? (
                    <span className="ml-1.5 text-xs text-gray-500">{formatDuration(Math.round(pulls[tab.index].duration))}</span>
                  ) : null}
                </Link>
              );
            }
          )}
        </nav>
      ) : null}
      <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {METRICS.map((m) => (
          <MetricCard
            key={m.key}
            metric={m}
            group={scopeGroup}
            tracked={tracked}
            icons={icons}
            empty={pull && !pullHasSpells ? "This run is from before spells were saved for each boss (tray 2.2.85); pick Whole run for them." : undefined}
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-gray-500">
        {pull
          ? `${pull.name}${pull.kill ? "" : " (wipe)"} only. Click a player for their spells, melee and ranged. DPS and HPS here are over the ${formatDuration(Math.round(pull.duration))} fight.`
          : "Click a player for their spells, melee and ranged. Pick a boss above for that fight alone. DPS and HPS count only the time each player was actually fighting."}
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Bosses</h2>
          {bossRows.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">No boss fights were logged in this run.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {bossRows.map((row) => {
                if (row.kind === "unfought")
                  return (
                    <li key={`unfought-${row.name}`} className="rounded bg-neutral-900/25 p-2 opacity-60">
                      <div className="flex items-center gap-3 grayscale">
                        <a href={bossUrl(run.instance, row.name)} target="_blank" rel="noreferrer">
                          <BossPortrait name={bossName(row.name)} fallback={bossEntry(run.instance, row.name)?.image} />
                        </a>
                        <div className="min-w-0 flex-1">
                          <a href={bossUrl(run.instance, row.name)} target="_blank" rel="noreferrer" className="font-semibold text-gray-300 hover:underline">
                            {bossName(row.name)}
                          </a>
                          <div className="text-xs text-gray-500">Not fought</div>
                        </div>
                      </div>
                    </li>
                  );
                const s = row.s;
                const b = s.shown;
                const i = s.shownIndex;
                const killAttempt = s.attempts.find((a) => a.kill);
                return (
                  <li key={`${s.id}-${s.name}`} className="rounded bg-neutral-900/40 p-2">
                    <div className="flex items-center gap-3">
                      <a href={bossUrl(run.instance, s.name)} target="_blank" rel="noreferrer" title="Open on Wowhead">
                        <BossPortrait name={s.name} fallback={bossEntry(run.instance, s.name)?.image} />
                      </a>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <a href={bossUrl(run.instance, s.name)} target="_blank" rel="noreferrer" className="font-semibold hover:underline">
                            {s.name}
                          </a>
                          <span className="text-xs tabular-nums text-gray-400">
                            {formatDuration(b.duration)} · {formatDuration(b.start - start)} in
                          </span>
                        </div>
                        <div className="text-xs">
                          {s.killed ? (
                            <span className="text-green-400">
                              Killed{s.attempts.length > 1 && killAttempt ? ` on attempt ${killAttempt.n}` : ""}
                            </span>
                          ) : (
                            <span className="text-red-400">Not killed</span>
                          )}
                          {s.wipes > 0 && (
                            <span className="text-gray-400">
                              {" "}
                              · {s.wipes} {s.wipes === 1 ? "wipe" : "wipes"}
                              {s.fullWipes > 0 ? ` (${s.fullWipes} full)` : ""}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {s.attempts.length > 1 && (
                      <ol className="mt-2 flex flex-wrap gap-1 text-[11px] tabular-nums">
                        {s.attempts.map((a) => (
                          <li
                            key={a.index}
                            title={`Attempt ${a.n}: ${a.kill ? "kill" : a.fullWipe ? "full wipe" : "wipe"}, ${formatDuration(a.duration)}, ${a.deaths} ${a.deaths === 1 ? "death" : "deaths"}${a.firstDeath ? `. First to die: ${a.firstDeath.name}${a.firstDeath.spell ? ` (${a.firstDeath.spell}${a.firstDeath.killer && a.firstDeath.killer !== a.firstDeath.spell ? `, ${a.firstDeath.killer}` : ""})` : ""}` : ""}`}
                            className={`rounded border px-1.5 py-0.5 ${
                              a.kill
                                ? "border-green-700/70 bg-green-900/30 text-green-300"
                                : a.fullWipe
                                  ? "border-red-700/80 bg-red-950/60 text-red-300"
                                  : "border-red-900/60 bg-red-950/30 text-red-300/80"
                            }`}
                          >
                            #{a.n} {a.kill ? "Kill" : a.fullWipe ? "Full wipe" : "Wipe"} · {formatDuration(a.duration)}
                            {a.deaths ? ` · ${a.deaths}☠` : ""}
                          </li>
                        ))}
                      </ol>
                    )}
                    {s.attempts.some((a) => !a.kill && a.firstDeath) ? (
                      <ul className="mt-1 text-[11px] text-gray-400">
                        {s.attempts
                          .filter((a) => !a.kill && a.firstDeath)
                          .map((a) => (
                            <li key={a.index}>
                              Wipe #{a.n}: <span className="text-red-300">{a.firstDeath!.name}</span> died first
                              {a.firstDeath!.spell ? ` to ${a.firstDeath!.spell}` : ""}
                              {a.firstDeath!.killer && a.firstDeath!.killer !== a.firstDeath!.spell ? ` (${a.firstDeath!.killer})` : ""}
                            </li>
                          ))}
                      </ul>
                    ) : null}
                    {(() => {
                      const rec = bossRecordFor(records, run.instance, s.name);
                      const tags: string[] = [];
                      // A record only means something once the boss has more than one kill here
                      if (!rec || rec.kills < 2) return null;
                      if (rec?.fastest && rec.fastest.runId === run.id && s.killed) tags.push(`★ Fastest kill (${formatDuration(rec.fastest.duration)})`);
                      if (rec?.topDps && rec.topDps.runId === run.id) tags.push(`★ Top DPS: ${rec.topDps.player} ${formatAmount(rec.topDps.dps)}`);
                      return tags.length ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {tags.map((t) => (
                            <span key={t} className="rounded border border-yellow-600/60 bg-yellow-900/20 px-1.5 py-0.5 text-[11px] text-yellow-300">
                              {t}
                            </span>
                          ))}
                        </div>
                      ) : rec?.fastest && s.killed ? (
                        <p className="mt-1 text-[11px] text-gray-500">
                          Record here: {formatDuration(rec.fastest.duration)}
                          {rec.topDps ? ` · top DPS ${rec.topDps.player} ${formatAmount(rec.topDps.dps)}` : ""}
                        </p>
                      ) : null;
                    })()}
                    <ul className="mt-2 grid grid-cols-1 gap-x-4 text-xs text-gray-300 sm:grid-cols-2">
                      {b.players.slice(0, 40).map((p) => (
                        <li key={p.name} className="flex justify-between tabular-nums">
                          <span className="flex min-w-0 items-center gap-1">
                            {tracked.get(p.name.toLowerCase())?.role ? (
                              <RoleIcon role={tracked.get(p.name.toLowerCase())!.role!} size={12} />
                            ) : null}
                            <span className="truncate">{p.name}</span>
                          </span>
                          <span>
                            {formatAmount(p.damage)}
                            <span className="ml-1 text-gray-500">({formatAmount(p.damage / Math.max(1, b.duration))} DPS)</span>
                            {(() => {
                              const parse = parseOf.get(`${i}:${nameKey(p.name)}`);
                              return parse ? (
                                <span
                                  className="ml-2 font-semibold"
                                  style={{ color: parseColor(parse.percent) }}
                                  title={`Warcraft Logs parse: ${parse.percent} for ${parse.spec} ${parse.className} ${parse.metric.toUpperCase()} (${formatAmount(parse.amount)}) on ${b.name}, out of ${parse.pool} parses`}
                                >
                                  {parse.percent}
                                  {parse.metric === "hps" ? <span className="text-[10px] font-normal"> heal</span> : null}
                                </span>
                              ) : (
                                (() => {
                                  const vt = vsTop.get(`${i}:${nameKey(p.name)}`);
                                  return vt ? (
                                    <span
                                      className="ml-2 text-xs text-gray-400"
                                      title={`Not a parse: this kill isn't on Warcraft Logs. ${vt.percent}% of the best ${vt.label} ${vt.metric.toUpperCase()} (${formatAmount(vt.best)}) on ${b.name} in Warcraft Logs Forever's top 100.`}
                                    >
                                      {vt.percent}% vs top
                                    </span>
                                  ) : null;
                                })()
                              );
                            })()}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {!s.killed && s.attempts.length > 0 ? (
                      <p className="mt-1 text-[11px] text-gray-500">Numbers from the last attempt.</p>
                    ) : null}
                    {(() => {
                      // Loot from this boss's corpse, with how often each drops here and its roll
                      const drops = loot.drops.filter((d) => d.src === s.name || d.src === b.name);
                      if (!drops.length) return null;
                      const ch = chances.get(b.name) ?? chances.get(s.name);
                      return (
                        <div className="mt-2 rounded border border-amber-900/50 bg-black/20 p-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-200/80">Loot</div>
                          <ul className="mt-0.5 flex flex-col gap-1">
                            {drops.map((d) => {
                              const roll = loot.rolls.find((r) => r.item === d.item && Math.abs(r.t - d.t) < 600);
                              const gotBy = loot.got.find((g) => g.item === d.item && Math.abs(g.t - d.t) < 900);
                              const c = ch?.items.get(d.item);
                              return (
                                <li key={`${d.item}-${d.t}`}>
                                  {roll ? (
                                    <RollLine r={roll} icons={itemIcons} />
                                  ) : (
                                    <div className="flex flex-wrap items-baseline gap-x-2 text-[11px]">
                                      <ItemName item={d.item} id={d.id} q={d.q} icons={itemIcons} />
                                      {gotBy ? <span className="text-gray-400">looted by {gotBy.who}</span> : null}
                                    </div>
                                  )}
                                  {ch && c ? (
                                    <div className="text-[10px] text-gray-500">
                                      Dropped in {c.n} of {ch.kills} tracked {ch.kills === 1 ? "kill" : "kills"} ({Math.round((c.n / ch.kills) * 100)}%)
                                    </div>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })()}
                    {(() => {
                      // What hit whom hardest, and who kicked or dispelled what, over every pull on this boss
                      const pulls = s.attempts.map((a) => run.data.bosses[a.index]);
                      const hits = new Map<string, { name: string; spell: string; amount: number; hits: number }>();
                      for (const pl of pulls)
                        for (const h of pl.taken ?? []) {
                          const k = `${h.name}|${h.spell}`;
                          const e = hits.get(k) ?? { ...h, amount: 0, hits: 0 };
                          e.amount += h.amount;
                          e.hits += h.hits;
                          hits.set(k, e);
                        }
                      const topHits = [...hits.values()].sort((a, c) => c.amount - a.amount).slice(0, 4);
                      const kicks = new Map<string, number>();
                      for (const pl of pulls)
                        for (const k of pl.kicks ?? []) {
                          const label = `${k.by} ${k.kind === "dispel" ? "dispelled" : "kicked"} ${k.spell ?? "?"}`;
                          kicks.set(label, (kicks.get(label) ?? 0) + 1);
                        }
                      if (!topHits.length && !kicks.size) return null;
                      return (
                        <details className="mt-2 text-[11px] text-gray-400">
                          <summary className="cursor-pointer text-gray-300">Damage taken and kicks</summary>
                          {topHits.length > 0 && (
                            <ul className="mt-1">
                              {topHits.map((h) => (
                                <li key={`${h.name}|${h.spell}`} className="flex justify-between gap-2 tabular-nums">
                                  <span className="truncate">
                                    <span className="text-gray-200">{h.name}</span> took {h.spell}
                                  </span>
                                  <span className="shrink-0">
                                    {formatAmount(h.amount)} <span className="text-gray-500">({h.hits} hits)</span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {kicks.size > 0 && (
                            <ul className="mt-1">
                              {[...kicks.entries()].map(([label, n]) => (
                                <li key={label}>
                                  {label}
                                  {n > 1 ? ` ×${n}` : ""}
                                </li>
                              ))}
                            </ul>
                          )}
                        </details>
                      );
                    })()}
                  </li>
                );
              })}
            </ol>
          )}
          {bossParses.length > 0 ? (
            <p className="mt-2 text-xs text-gray-500">
              Coloured numbers are each player&apos;s parse from{" "}
              <a href={WCL_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
                Warcraft Logs Forever
              </a>
              , for kills someone uploaded there:{" "}
              {bossParses.map((bp, k) => (
                <span key={bp.index}>
                  {k ? ", " : ""}
                  <a href={reportOf.get(bp.index)} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
                    {bp.boss}
                  </a>
                </span>
              ))}
              .
            </p>
          ) : null}
          {isRaid(run) && run.data.bosses.some((b, k) => b.kill && !parsedBosses.has(k)) ? (
            <p className="mt-2 text-xs text-gray-500">
              {bossParses.length ? "Some kills aren't" : "These kills aren't"} on{" "}
              <a href={WCL_URL} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
                Warcraft Logs Forever
              </a>{" "}
              yet, so they have no parses. Grey &quot;vs top&quot; numbers there are each player&apos;s DPS (HPS for healers) as a share of
              the best of their spec in Warcraft Logs&apos; top 100 for that boss. Upload the combat log to Warcraft Logs and paste the
              report link below for real parses.
            </p>
          ) : null}
          {isRaid(run) ? <WclReportBox runId={runId} code={wclReport} memberIds={memberIds} /> : null}
        </section>

        <section className="rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Deaths</h2>
          {run.data.deaths.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">Nobody died. Nice.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2">
              {run.data.deaths.map((d, i) => (
                <li key={i} className="rounded bg-neutral-900/40 p-2 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span>
                      <span className="font-semibold">{d.name}</span>
                      {environmentDeath(d) ? (
                        <span className="text-gray-300"> {environmentDeath(d)}</span>
                      ) : d.spell ? (
                        <span className="text-gray-300">
                          {" "}
                          died to {d.spell}
                          {d.killer && d.killer !== d.spell ? ` (${d.killer})` : ""}
                        </span>
                      ) : (
                        <span className="text-gray-300"> died</span>
                      )}
                      {d.boss ? <span className="text-xs text-gray-500"> · {bossName(d.boss)}</span> : null}
                    </span>
                    <span className="text-xs tabular-nums text-gray-400">{formatDuration(d.t - start)} in</span>
                  </div>
                  {d.hits.length > 0 ? (
                    <ul className="mt-1 text-xs text-gray-400">
                      {d.hits.map((h, j) => (
                        <li key={j} className="tabular-nums">
                          {h.dt.toFixed(1)}s · {h.spell}
                          {h.source ? ` (${h.source})` : ""} · {formatAmount(h.amount)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          {run.data.feigns?.length ? (
            <p className="mt-3 text-xs text-gray-500">
              Not counted as deaths - Feign Death:{" "}
              {[...run.data.feigns
                .reduce((m, d) => m.set(d.name, (m.get(d.name) ?? 0) + 1), new Map<string, number>())
                .entries()]
                .map(([n, c]) => `${n}${c > 1 ? ` ×${c}` : ""}`)
                .join(", ")}
            </p>
          ) : null}
        </section>
      </div>
      {hasAddon ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <section className="rounded bg-neutral-800 p-4">
            <h2 className="font-bold">Loot rolls</h2>
            {loot.rolls.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No rolls seen.</p>
            ) : (
              <ul className="mt-2 flex max-h-[28rem] flex-col gap-2 overflow-y-auto pr-1">
                {loot.rolls.map((r) => (
                  <li key={`${r.item}-${r.t}`} className="rounded bg-neutral-900/40 p-1.5">
                    <RollLine r={r} icons={itemIcons} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded bg-neutral-800 p-4">
            <h2 className="font-bold">Who got what</h2>
            {loot.got.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No green or better loot seen.</p>
            ) : (
              <ul className="mt-2 flex max-h-[28rem] flex-col gap-1.5 overflow-y-auto pr-1 text-sm">
                {[...new Set(loot.got.map((g) => g.who))].map((who) => (
                  <li key={who} className="rounded bg-neutral-900/40 px-2 py-1.5">
                    <span className="font-semibold">{who}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
                      {loot.got
                        .filter((g) => g.who === who)
                        .map((g) => {
                          const roll = rollFor(loot.rolls, g);
                          return (
                            <span key={`${g.item}-${g.t}`} className={roll ? "w-full" : undefined}>
                              <ItemName item={g.item} id={g.id} q={g.q} icons={itemIcons} />
                              {g.count ? ` ×${g.count}` : ""}
                              {roll ? (
                                <span className="block text-[11px]">
                                  <RollChips r={roll} />
                                </span>
                              ) : null}
                            </span>
                          );
                        })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded bg-neutral-800 p-4">
            <h2 className="font-bold">Gold, XP and quests</h2>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm">
              {loot.players.map((p) => (
                <li key={p.name} className="rounded bg-neutral-900/40 px-2 py-1.5">
                  <span className="font-semibold">{p.name}</span>
                  <span className="block text-xs text-gray-400">
                    {[
                      p.runs > 1 ? `Across ${p.runs} runs in one visit` : null,
                      p.money ? `${money(p.money)} gained` : null,
                      p.xp ? `${p.xp.toLocaleString()} XP` : null,
                      p.durabilityLost ? `${p.durabilityLost}% durability lost` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Nothing gained"}
                  </span>
                  {Object.keys(p.rep).length > 0 && (
                    <span className="block text-xs text-gray-500">
                      {Object.entries(p.rep)
                        .map(([f, n]) => `+${n} ${f}`)
                        .join(" · ")}
                    </span>
                  )}
                  {p.quests.length > 0 && (
                    <span className="block text-xs text-gray-500">
                      Quests: {p.quests.map((q) => q.name ?? `#${q.id}`).join(", ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
      {(() => {
        const end = new Date(run.ended_at).getTime() / 1000;
        const MARGIN = 120;
        const comings = run.data.group
          .filter((p) => p.firstSeen && p.lastSeen)
          .map((p) => ({
            name: p.name,
            late: p.firstSeen! - start > MARGIN ? p.firstSeen! - start : 0,
            early: end - p.lastSeen! > MARGIN ? end - p.lastSeen! : 0,
            leftAt: p.lastSeen! - start,
          }))
          .filter((c) => c.late || c.early);
        const potions = run.data.group
          .filter((p) => p.consumables && Object.keys(p.consumables).length)
          .map((p) => ({ name: p.name, used: Object.entries(p.consumables!).sort((a, b) => b[1] - a[1]) }));
        const rezzes = run.data.rezzes ?? [];
        if (!comings.length && !potions.length && !rezzes.length) return null;
        return (
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Joined late or left early</h2>
              {comings.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">Everyone was there start to finish.</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {comings.map((c) => {
                    const wipeBefore = c.early
                      ? summarizeBosses(run)
                          .flatMap((b) => b.attempts.map((a) => ({ boss: b.name, a })))
                          .filter(({ a }) => !a.kill && a.start + a.duration - start <= c.leftAt + 5)
                          .at(-1)
                      : undefined;
                    return (
                      <li key={c.name} className="rounded bg-neutral-900/40 px-2 py-1.5">
                        <span className="font-semibold">{c.name}</span>
                        <span className="block text-xs text-gray-400">
                          {c.late ? `Joined ${formatDuration(c.late)} in` : ""}
                          {c.late && c.early ? " · " : ""}
                          {c.early
                            ? `Left ${formatDuration(c.leftAt)} in${
                                wipeBefore ? `, after the wipe on ${wipeBefore.boss}` : ""
                              }`
                            : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Potions and healthstones</h2>
              {potions.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">None used.</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {potions.map((p) => (
                    <li key={p.name} className="rounded bg-neutral-900/40 px-2 py-1.5">
                      <span className="font-semibold">{p.name}</span>
                      <span className="block text-xs text-gray-400">
                        {p.used.map(([n, c]) => `${n}${c > 1 ? ` ×${c}` : ""}`).join(" · ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded bg-neutral-800 p-4">
              <h2 className="font-bold">Resurrections</h2>
              {rezzes.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">Nobody was brought back.</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {rezzes.map((z, n) => (
                    <li key={n} className="rounded bg-neutral-900/40 px-2 py-1.5">
                      <span className="font-semibold">{z.who}</span>
                      <span className="block text-xs text-gray-400">
                        {z.by ? `by ${z.by}` : "brought back"}
                        {z.spell ? ` (${z.spell})` : ""}
                        {z.boss ? ` during ${z.boss}` : ""} · {formatDuration(Math.max(0, z.t - start))} in
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        );
      })()}
      <p className="mt-2 text-xs text-gray-500">
        Joining, leaving, potions, resurrections and per-boss damage taken come from tray app 2.2.68 or newer; loot,
        rolls, gold, XP and quests from each player&apos;s tracker addon 1.9.25 or newer. Drop chances count kills here
        where someone&apos;s addon was watching.
      </p>
      {/* Wowhead's hover tooltips for the spell and item links */}
      <Script id="wh-tooltips-config" strategy="afterInteractive">
        {`window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false };`}
      </Script>
      <Script src="https://wow.zamimg.com/js/tooltips.js" strategy="afterInteractive" />
    </main>
  );
}
