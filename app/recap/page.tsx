import type { Metadata } from "next";
import Link from "next/link";
import { weekList } from "../../lib/competitions";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { weeklyRecap, type Line } from "../../lib/weeklyRecap";
import { addWeeks, weekStart } from "../../lib/weeks";
import CopyResults from "../competitions/CopyResults";
import GameIcon from "../GameIcon";
import { PlayerName } from "../Look";
import MvpCard from "./MvpCard";
import RecapTabs from "./RecapTabs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly Recap · WoW Forever Tracker" };

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Adelaide" });
const span = (week: string) => `${day(weekStart(week))} – ${day(weekStart(addWeeks(week, 1)) - 3600)}`;

const Say = ({ l }: { l: Line }) => (l.href ? <Link href={l.href} className="hover:text-amber-300 hover:underline">{l.text}</Link> : <>{l.text}</>);

export default async function RecapPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week: asked } = await searchParams;
  const weeks = weekList();
  // The last finished week, until someone asks for another
  const week = asked && weeks.includes(asked) ? asked : weeks[1] ?? weeks[0];
  const r = await weeklyRecap(week).catch((e) => {
    console.error("weekly recap:", e);
    return null;
  });

  const text = r && [
    `**Weekly recap, ${span(week)}**${r.over ? "" : " (so far)"}`,
    ...(r.moment ? [`🏆 ${r.moment.text}`] : []),
    ...(r.mvp.who.length ? [`👑 ${r.over ? "MVP" : "MVP so far"}: ${r.mvp.who.map((id) => r.who.find((p) => p.id === id)!.name).join(" and ")} (${r.mvp.points} points)`] : []),
    "",
    ...r.players.map((p) => `**${p.player.name}**: ${p.highlight.text}${p.stats.length ? ` (${p.stats.join(", ")})` : ""}`),
    ...(r.luck.length ? ["", ...r.luck.map((l) => `🎲 ${l.label}: ${l.text}`)] : []),
    ...(r.stats.length ? ["", r.stats.map((s) => `${s.label}: ${s.value}`).join(" · ")] : []),
  ].join("\n");

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Weekly Recap</h1>
      <RecapTabs at="week" />
      <nav aria-label="Week" className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-1">
        {weeks.slice(0, 12).map((x, i) => (
          <Link key={x} href={`/recap?week=${x}`} aria-current={x === week ? "true" : undefined} className={`tab-btn shrink-0 ${x === week ? "tab-btn-active" : ""}`}>
            {i ? span(x) : "This week so far"}
          </Link>
        ))}
      </nav>

      {!r ? (
        <p className="mt-6 text-red-400">The recap couldn&apos;t load. Try again in a minute.</p>
      ) : r.players.length === 0 ? (
        <p className="mt-6 text-gray-400">{r.over ? "A quiet week: nothing was recorded." : "Nothing recorded yet this week."}</p>
      ) : (
        <>
          <section className="mt-4 rounded-lg border border-amber-700 bg-neutral-900/80 p-4">
            <p className="text-xs text-gray-400">{r.over ? "Moment of the week" : "Moment of the week so far"}, {span(week)}</p>
            <h2 className="mt-1 text-xl font-bold">{r.moment ? <Say l={r.moment} /> : "Everyone did their own thing"}</h2>
            <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {r.stats.map((s) => (
                <div key={s.label} className="rounded border border-neutral-700 bg-neutral-800 p-3">
                  <dt className="text-xs text-gray-400">{s.label}</dt>
                  <dd className="mt-1 text-lg font-bold text-amber-300">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <MvpCard mvp={r.mvp} players={r.who} over={r.over} />

          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {r.players.map(({ player: p, highlight, more, stats }) => (
              <section key={p.id} className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
                <Link href={`/account/${p.id}`} className="inline-flex items-center gap-2 font-semibold hover:underline">
                  {p.main && <GameIcon src={characterAvatarUrl(p.main.id)} name={classIcon(p.main.cls)} label={p.main.cls} size={36} round />}
                  <PlayerName id={p.id} name={p.name} title />
                </Link>
                <h2 className="mt-3 text-lg font-bold"><Say l={highlight} /></h2>
                {more.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1 text-sm text-gray-300">
                    {more.map((l) => <li key={l.text}><Say l={l} /></li>)}
                  </ul>
                )}
                {stats.length > 0 && <p className="mt-3 text-xs text-gray-400">{stats.join(" · ")}</p>}
              </section>
            ))}
          </div>

          {r.luck.length > 0 && (
            <section className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
              <h2 className="text-lg font-bold">Luck of the dice</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {r.luck.map((l) => (
                  <div key={l.label}>
                    <dt className="text-xs text-gray-400">{l.label}</dt>
                    <dd className="mt-1"><Say l={l} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {r.oops.length > 0 && (
            <details className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
              <summary className="cursor-pointer font-bold">Deaths worth a laugh</summary>
              <ul className="mt-3 flex flex-col gap-1 text-sm text-gray-300">
                {r.oops.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </details>
          )}

          <section className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Share it</h2>
              <CopyResults text={text!} label="Copy for Discord" />
            </div>
            <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm text-gray-300">{text}</pre>
          </section>
          <p className="mt-4 text-xs text-gray-500">DPS comes from your own combat logs, not Warcraft Logs. Gold and deaths are never in the shared text.</p>
        </>
      )}
    </main>
  );
}
