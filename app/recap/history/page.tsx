import type { Metadata } from "next";
import Link from "next/link";
import { AWARDS } from "../../../lib/awards";
import { groupHistory } from "../../../lib/groupHistory";
import { addWeeks, weekStart } from "../../../lib/weeks";
import RecapTabs from "../RecapTabs";
import Timeline from "./Timeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata: Metadata = { title: "Group History · WoW Forever Tracker" };

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Adelaide" });
const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const card = "rounded-lg border border-neutral-700 bg-neutral-900/80 p-4";

export default async function HistoryPage() {
  const h = await groupHistory().catch((e) => (console.error("group history:", e), null));
  const names = new Map(h?.players.map((p) => [p.id, p.name]));
  const who = (ids: string[]) => list(ids.map((id) => names.get(id) ?? "Unknown"));
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Group History</h1>
      <RecapTabs at="history" />
      {!h ? <p className="mt-6 text-red-400">The history couldn&apos;t load. Try again in a minute.</p> : (
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Timeline events={h.events} players={h.players.map(({ id, name }) => ({ id, name }))} />
          <div className="flex flex-col gap-4 max-xl:order-first">
            <section className={card}>
              <h2 className="text-lg font-bold">Shared milestones</h2>
              {h.since && <p className="mt-1 text-xs text-gray-400">Everyone&apos;s runs added up, since they were first recorded on {day(h.since)}.</p>}
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {h.milestones.map((m) => (
                  <li key={m.key}>
                    <p className="flex justify-between gap-2 text-sm"><span>{m.label}</span><b className="text-amber-300">{m.n.toLocaleString("en-US")} <span className="font-normal text-gray-400">/ {m.next.toLocaleString("en-US")}</span></b></p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded bg-neutral-800" aria-hidden="true"><i className="block h-full bg-amber-500" style={{ width: `${m.next ? Math.min(100, (100 * m.n) / m.next) : 0}%` }} /></div>
                  </li>
                ))}
              </ul>
            </section>
            <section className={card}>
              <h2 className="text-lg font-bold">Hall of Fame</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {h.fame.map((f) => (
                  <li key={f.title} className="rounded border border-neutral-700 bg-neutral-800 p-2.5 [overflow-wrap:anywhere] sm:p-3">
                    <p className="text-xs text-gray-400">{f.title}</p>
                    <p className="mt-0.5 font-bold text-amber-200">{who(f.who)}</p>
                    <p className="mt-0.5 text-sm text-gray-200">{f.href ? <Link href={f.href} className="hover:text-amber-300 hover:underline">{f.text}</Link> : f.text}</p>
                    {f.at && <p className="mt-0.5 text-xs text-gray-400">{day(f.at)}</p>}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-gray-400">Fastest clears and boss records for every place are on the <Link href="/leaderboards" className="text-amber-300 hover:underline">Leaderboards</Link>.</p>
            </section>
            <section className={card}>
              <h2 className="text-lg font-bold">Player awards</h2>
              {h.awards.length === 0 ? <p className="mt-2 text-sm text-gray-300">None won yet. Vote on last week&apos;s in the <Link href="/recap#awards" className="text-amber-300 hover:underline">Weekly Recap</Link>. It takes two votes to win one.</p> : (
                <ul className="mt-3 flex flex-col gap-2 text-sm">
                  {h.awards.map((a) => (
                    <li key={`${a.week}${a.key}${a.text}`}><b className="text-amber-200">{who(a.who)}</b>: {AWARDS[a.key]}{a.text ? ` (${a.text})` : ""}<span className="text-xs text-gray-400"> · week to {day(weekStart(addWeeks(a.week, 1)) - 3600)}</span></li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
