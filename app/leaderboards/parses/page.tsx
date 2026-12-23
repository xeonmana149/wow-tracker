import type { Metadata } from "next";
import Link from "next/link";
import { formatAmount, RUN_CLASS_COLORS } from "../../../lib/runs";
import { parseColor } from "../../../lib/foreverLogs";
import { WCL_URL } from "../../../lib/warcraftLogs";
import { loadBestParses, type BestParse } from "../../../lib/parseBoard";
import { playersOf, rankOn, rankOpen, sharedBosses, type Metric, type PlayerParses } from "../../../lib/parseRanking";

// Parse leaderboard (2026-12-03, "add a parse ranking to leaderboard"): best
// parses on each boss from uploaded runs, scored on Warcraft Logs Forever.
// Since 2026-12-24 it opens on the same bosses for everyone ranked.
//   ?view=same (default) | open | progress   ?role=dps (default) | hps
//   ?set=ours (default) | <raid> | <boss>|<boss>...   ?boss=Name for one boss
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Parses · WoW Forever Tracker" };

type Query = { boss?: string; view?: string; role?: string; set?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ParseLeaderboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const { best: all, byName, progress } = await loadBestParses();
  const role: Metric = one(q.role) === "hps" ? "hps" : "dps";
  const boss = one(q.boss);
  const view = boss ? "boss" : one(q.view) === "open" ? "open" : one(q.view) === "progress" ? "progress" : "same";

  const raidOf = new Map(all.map((p) => [p.boss, p.location]));
  const raids = [...new Set(raidOf.values())].sort();
  const order = [...raidOf.keys()].sort((a, b) => raidOf.get(a)!.localeCompare(raidOf.get(b)!) || a.localeCompare(b));
  const players = playersOf(all, role);

  // The bosses compared
  const ours = sharedBosses(players, new Set(byName.keys()), order);
  const asked = one(q.set);
  const picked = asked && asked !== "ours" ? (raids.includes(asked) ? order.filter((b) => raidOf.get(b) === asked) : order.filter((b) => asked.split("|").includes(b))) : [];
  const set = picked.length ? picked : ours.length ? ours : order;
  const same = view === "same" ? rankOn(players, set) : { ranked: [], short: [] };
  const open = view === "open" ? rankOpen(players) : [];
  const oneBoss = view === "boss" ? players.flatMap((p) => p.by.get(boss!) ?? []).sort((a, b) => b.percent - a.percent) : [];

  const href = (n: Query) => {
    const next: Query = { boss, view: view === "boss" ? undefined : view, role, set: asked, ...n };
    const p = new URLSearchParams();
    if (next.boss) p.set("boss", next.boss);
    if (!next.boss && next.view && next.view !== "same") p.set("view", next.view);
    if (next.role === "hps") p.set("role", "hps");
    if (!next.boss && (next.view ?? "same") === "same" && next.set && next.set !== "ours") p.set("set", next.set);
    return `/leaderboards/parses${p.size ? `?${p}` : ""}`;
  };
  const isSet = (l: string[]) => l.length === set.length && l.every((b) => set.includes(b));
  const tab = (on: boolean) => `tab-btn shrink-0 px-3 py-1.5 text-sm ${on ? "tab-btn-active" : ""}`;

  const name = (n: string, className: string) => {
    const c = byName.get(n.toLowerCase());
    const style = { color: RUN_CLASS_COLORS[className] };
    return c ? <Link href={`/character/${c.id}`} className="font-semibold hover:underline" style={style}>{n}</Link> : <span className="font-semibold" style={style}>{n}</span>;
  };
  const row = (n: string) => `flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3 ${byName.has(n.toLowerCase()) ? "border-amber-600/70 bg-amber-950/20" : "border-neutral-700 bg-neutral-900/40"}`;
  const chips = (p: PlayerParses, bosses: string[]) => (
    <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-xs">
      {bosses.map((b) => {
        const x = p.by.get(b) as BestParse;
        return (
          <Link key={b} href={`/character/${x.characterId}/runs/${x.runId}`} title={`${b}: ${formatAmount(x.amount)} ${role.toUpperCase()}`} className="text-gray-400 hover:underline">
            {b.split(/,| the | of /)[0]} <b className="tabular-nums" style={{ color: parseColor(x.percent) }}>{x.percent}</b>
          </Link>
        );
      })}
    </span>
  );
  const what = role === "dps" ? "damage" : "healing";

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <Link href="/leaderboards" className="text-sm text-gray-400">← Leaderboards</Link>
      <h1 className="mt-2 text-4xl font-bold">Parses</h1>
      <p className="mt-1 text-sm text-gray-400">
        Everyone&apos;s best parse on each raid boss in the <Link href="/runs?tab=raids" className="text-amber-300 hover:underline">raids logged here</Link>, from{" "}
        <a href={WCL_URL} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline">Warcraft Logs Forever</a>. A parse compares a kill with others of the same spec. Our characters have a gold border.
      </p>

      <nav aria-label="Ranking" className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
        <Link href={href({ boss: undefined, view: "same" })} aria-current={view === "same" ? "page" : undefined} className={tab(view === "same")}>Same bosses</Link>
        <Link href={href({ boss: undefined, view: "open" })} aria-current={view === "open" ? "page" : undefined} className={tab(view === "open")}>Any bosses</Link>
        <Link href={href({ view: "same", boss: view === "boss" ? boss : order[0] })} aria-current={view === "boss" ? "page" : undefined} className={tab(view === "boss")}>One boss</Link>
        <Link href={href({ boss: undefined, view: "progress" })} aria-current={view === "progress" ? "page" : undefined} className={tab(view === "progress")}>Bosses killed</Link>
      </nav>
      {view !== "progress" && (
        <nav aria-label="Role" className="mt-2 flex gap-1.5">
          <Link href={href({ role: "dps" })} aria-current={role === "dps" ? "true" : undefined} className={tab(role === "dps")}>Damage</Link>
          <Link href={href({ role: "hps" })} aria-current={role === "hps" ? "true" : undefined} className={tab(role === "hps")}>Healing</Link>
        </nav>
      )}

      {all.length === 0 && view !== "progress" ? (
        <p className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          No parses to show right now. They appear once a raid logged here is also on Warcraft Logs, and can go missing for up to an hour when its limit is used up.
        </p>
      ) : view === "same" ? (
        <>
          <section className="mt-4 rounded border border-neutral-700 bg-neutral-800 p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-300">Compare on</span>
              {ours.length > 0 && <Link href={href({ set: "ours" })} className={tab(isSet(ours))}>Bosses we all have ({ours.length})</Link>}
              {raids.map((r) => {
                const l = order.filter((b) => raidOf.get(b) === r);
                return <Link key={r} href={href({ set: r })} className={tab(isSet(l))}>{r} ({l.length})</Link>;
              })}
              {raids.length > 1 && <Link href={href({ set: order.join("|") })} className={tab(isSet(order))}>All {order.length}</Link>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Bosses compared">
              {order.map((b) => {
                const on = set.includes(b);
                const next = on ? set.filter((x) => x !== b) : order.filter((x) => x === b || set.includes(x));
                return next.length ? (
                  <Link key={b} href={href({ set: next.join("|") })} scroll={false} title={`${on ? "Leave out" : "Add"} ${b} (${raidOf.get(b)})`} className={`rounded border px-2 py-1 ${on ? "border-amber-600/70 text-amber-200" : "border-neutral-700 text-gray-500"}`}>
                    {on ? "✓ " : "+ "}{b}
                  </Link>
                ) : (
                  <span key={b} className="rounded border border-amber-600/70 px-2 py-1 text-amber-200">✓ {b}</span>
                );
              })}
            </div>
          </section>
          <p className="mt-3 text-sm text-gray-400">
            {same.ranked.length === 0 ? `Nobody has a ${what} parse on ${set.length === 1 ? "this boss" : `all ${set.length} of these bosses`}. Leave some out to compare more people.` : `${same.ranked.length} ${same.ranked.length === 1 ? "player has" : "players have"} a ${what} parse on ${set.length === 1 ? "this boss" : `all ${set.length} bosses`}, ranked by their average.`}
          </p>
          <ol className="mt-2 flex flex-col gap-2">
            {same.ranked.map((o) => (
              <li key={o.player} className={row(o.player)}>
                <span className="w-8 text-center text-lg font-bold text-gray-400">{o.place}</span>
                <div className="min-w-0 flex-1">{name(o.player, o.className)}{chips(o, set)}</div>
                <span className="text-2xl font-bold tabular-nums" style={{ color: parseColor(o.avg) }}>{o.avg}</span>
              </li>
            ))}
          </ol>
          {same.short.length > 0 && (
            <details className="mt-4 rounded border border-neutral-700 bg-neutral-900/40 p-3 text-sm">
              <summary className="cursor-pointer text-gray-300">{same.short.length} not ranked, missing at least one of these bosses</summary>
              <ul className="mt-2 space-y-1 text-xs text-gray-400">
                {same.short.map((p) => (
                  <li key={p.player}>{name(p.player, p.className)}: missing {p.missing.length > 3 ? `${p.missing.length} of ${set.length}` : p.missing.join("; ")}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : view === "open" ? (
        <>
          <p className="mt-3 text-sm text-gray-400">Each player&apos;s average over whichever bosses they have, so someone with one good kill can lead. For a fair comparison use <Link href={href({ view: "same" })} className="text-amber-300 hover:underline">Same bosses</Link>.</p>
          <ol className="mt-2 flex flex-col gap-2">
            {open.map((o) => (
              <li key={o.player} className={row(o.player)}>
                <span className="w-8 text-center text-lg font-bold text-gray-400">{o.place}</span>
                <div className="min-w-0 flex-1">
                  {name(o.player, o.className)}
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${o.by.size < 3 ? "bg-amber-950 text-amber-300" : "bg-neutral-800 text-gray-300"}`}>{o.by.size} of {order.length} bosses</span>
                  {chips(o, order.filter((b) => o.by.has(b)))}
                </div>
                <span className="text-2xl font-bold tabular-nums" style={{ color: parseColor(o.avg) }}>{o.avg}</span>
              </li>
            ))}
          </ol>
        </>
      ) : view === "boss" ? (
        <>
          <nav aria-label="Boss" className="mt-3 flex flex-wrap gap-1.5">
            {order.map((b) => <Link key={b} href={href({ boss: b })} title={raidOf.get(b)} aria-current={b === boss ? "true" : undefined} className={tab(b === boss)}>{b}</Link>)}
          </nav>
          {oneBoss.length === 0 && <p className="mt-3 text-sm text-gray-400">No {what} parses on this boss yet.</p>}
          <ol className="mt-3 flex flex-col gap-2">
            {oneBoss.map((b) => (
              <li key={b.player} className={row(b.player)}>
                <span className="w-8 text-center text-lg font-bold text-gray-400">{oneBoss.filter((x) => x.percent > b.percent).length + 1}</span>
                <div className="min-w-0 flex-1">
                  {name(b.player, b.className)}
                  <div className="text-xs text-gray-400">
                    {b.className} · {formatAmount(b.amount)} {b.metric.toUpperCase()} · <Link href={`/character/${b.characterId}/runs/${b.runId}`} className="hover:underline">the run</Link>
                  </div>
                </div>
                <span className="text-2xl font-bold tabular-nums" style={{ color: parseColor(b.percent) }}>{b.percent}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm text-gray-400">How many different bosses each player was there to kill, in raids logged here. It says nothing about parses, and kills nobody here logged aren&apos;t counted.</p>
          <div className="mt-2 grid gap-4 md:grid-cols-2">
            {[...progress].sort((a, b) => a.raid.localeCompare(b.raid)).map((r) => {
              const shown = new Map<string, { player: string; className: string | null }>();
              for (const p of all) shown.set(p.player.toLowerCase(), { player: p.player, className: p.className });
              for (const c of byName.values()) shown.set(c.name.toLowerCase(), { player: c.name, className: c.class });
              const list = [...r.killed].flatMap(([k, s]) => (shown.has(k) ? [{ ...shown.get(k)!, n: s.size, left: r.bosses.filter((b) => !s.has(b)) }] : [])).sort((a, b) => b.n - a.n || Number(byName.has(b.player.toLowerCase())) - Number(byName.has(a.player.toLowerCase())) || a.player.localeCompare(b.player));
              return (
                <section key={r.raid} className="rounded border border-neutral-700 bg-neutral-800 p-3">
                  <h2 className="text-lg">{r.raid}</h2>
                  <ul className="mt-1 text-sm">
                    {list.map((p) => (
                      <li key={p.player} className={`flex items-baseline justify-between gap-3 border-b border-neutral-700/60 px-1 py-1 ${byName.has(p.player.toLowerCase()) ? "bg-amber-950/30" : ""}`}>
                        <span className="min-w-0">
                          {name(p.player, p.className ?? "")}
                          {byName.has(p.player.toLowerCase()) && p.left.length > 0 && <span className="block text-xs text-gray-400">Still to kill: {p.left.join("; ")}</span>}
                        </span>
                        <span className="shrink-0 tabular-nums text-gray-300">{p.n} / {r.bosses.length}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
      <p className="mt-4 text-xs text-gray-500">Only raids logged here count, so an average can differ from Average raid parse on a character&apos;s page, which covers every kill on Warcraft Logs. Tanks are ranked by their damage.</p>
    </main>
  );
}
