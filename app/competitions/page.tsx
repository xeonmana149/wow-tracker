import type { Metadata } from "next";
import Link from "next/link";
import { competitions } from "../../lib/competitions";
import type { Player, WeekResult } from "../../lib/competitionTypes";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { isWeek } from "../../lib/weeks";
import GameIcon from "../GameIcon";
import { PlayerName } from "../Look";
import { bingoCard, FIRST_CARD } from "../../lib/groupBingo";
import Bingo from "./Bingo";
import CopyResults from "./CopyResults";
import Rivalries from "./Rivalries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly Competitions · WoW Forever Tracker" };

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Adelaide" });
const span = (w: WeekResult) => `${day(w.start)} – ${day(w.end - 3600)}`;
const MEDAL = ["text-amber-300", "text-gray-300", "text-orange-400"];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function leaders(w: WeekResult) {
  return w.standings.filter((s) => s.place === 1 && s.points > 0);
}

function Who({ p, size = 28 }: { p: Player; size?: number }) {
  return (
    <Link href={`/account/${p.id}`} className="inline-flex min-w-0 items-center gap-2 font-semibold hover:underline">
      {p.main && <GameIcon src={characterAvatarUrl(p.main.id)} name={classIcon(p.main.cls)} label={p.main.cls} size={size} round />}
      <span className="truncate"><PlayerName id={p.id} name={p.name} /></span>
    </Link>
  );
}

export default async function CompetitionsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const [{ week: asked }, data] = await Promise.all([
    searchParams,
    competitions().catch((e) => {
      console.error("competitions:", e);
      return null;
    }),
  ]);
  if (!data)
    return (
      <main className="mx-auto max-w-[1500px] p-4 md:p-6">
        <h1 className="text-3xl font-bold">Weekly Competitions</h1>
        <p className="mt-6 text-red-400">The competitions couldn&apos;t load. Try again in a minute.</p>
      </main>
    );
  const { players, weeks } = data;
  const w = (isWeek(asked) && weeks.find((x) => x.week === asked)) || weeks[0];
  const card = w.week >= FIRST_CARD ? await bingoCard(w.week).catch((e) => (console.error("bingo:", e), null)) : null;
  const who = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => who.get(id)?.name ?? "Unknown";
  const top = leaders(w);
  const past = weeks.filter((x) => x.over);
  const titles = players.map((p) => ({ p, n: past.filter((x) => leaders(x).some((s) => s.player === p.id)).length })).filter((t) => t.n).sort((a, b) => b.n - a.n);

  const text = [
    `Weekly Competitions, ${span(w)}${w.over ? "" : " (so far)"}`,
    ...w.standings.filter((s) => s.points).map((s) => `${s.place}. ${name(s.player)}: ${plural(s.points, "point")}, ${plural(s.wins, "win")}`),
    "",
    ...w.competitions.flatMap((c) => {
      const first = c.entries.filter((e) => e.place === 1);
      return first.length ? [`${c.name}: ${first.map((e) => name(e.player)).join(" and ")} (${first[0].text})`] : [];
    }),
  ].join("\n");

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Weekly Competitions</h1>
      <p className="mt-3 max-w-3xl text-gray-400">
        A new round every Monday. Just play: everything is counted from your runs and the game&apos;s own statistics, across all your characters.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Week" className="flex max-w-full gap-2 overflow-x-auto pb-1">
          {weeks.slice(0, 12).map((x, i) => (
            <Link key={x.week} href={i ? `/competitions?week=${x.week}` : "/competitions"} aria-current={x === w ? "true" : undefined} className={`tab-btn shrink-0 ${x === w ? "tab-btn-active" : ""}`}>
              {i ? span(x) : "This week"}
            </Link>
          ))}
        </nav>
        <CopyResults text={text} />
        <Link href={`/recap?week=${w.week}`} className="tab-btn">Weekly recap</Link>
      </div>

      <section className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">
            {top.length === 0 ? "Nobody has scored yet" : `${top.map((s) => name(s.player)).join(" and ")} ${w.over ? "won the week" : top.length > 1 ? "are level" : "is ahead"}`}
          </h2>
          <span className="text-xs text-gray-400">{w.over ? span(w) : `${span(w)}, ends Sunday at midnight Adelaide time`}</span>
        </div>
        <ol className="mt-3 grid gap-2 xl:grid-cols-3">
          {w.standings.filter((s) => s.points > 0).map((s) => (
            <li key={s.player} className="flex items-center gap-3 rounded border border-neutral-700 bg-neutral-800 p-3">
              <b className={`text-2xl ${MEDAL[s.place - 1] ?? "text-gray-500"}`}>{s.place}</b>
              <div className="min-w-0 flex-1">{who.has(s.player) && <Who p={who.get(s.player)!} size={36} />}</div>
              <div className="shrink-0 text-right">
                <b className="text-amber-300">{plural(s.points, "point")}</b>
                <div className="text-xs text-gray-400">{plural(s.wins, "win")}</div>
              </div>
            </li>
          ))}
        </ol>
        {titles.length > 0 && (
          <p className="mt-3 text-sm text-gray-400">Weeks won so far: {titles.map((t) => `${t.p.name} ${t.n}`).join(", ")}</p>
        )}
      </section>

      {card && <Bingo card={card} over={w.over} />}

      <Rivalries />

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        {w.competitions.map((c) => {
          const most = Math.max(1, ...c.entries.map((e) => e.value));
          return (
            <section key={c.key} className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
              <h2 className="text-lg font-bold">{c.name}</h2>
              <p className="mt-1 text-xs text-gray-400">{c.rule}</p>
              {c.entries.length === 0 ? (
                <p className="mt-3 text-sm text-gray-500">{w.over ? "Nobody placed that week." : "Nobody has placed yet. It's wide open."}</p>
              ) : (
                <ol className="mt-3 flex flex-col gap-3">
                  {c.entries.map((e) => (
                    <li key={e.player}>
                      <div className="flex items-center gap-3">
                        <b className={`w-4 text-center ${MEDAL[e.place - 1] ?? "text-gray-500"}`}>{e.place}</b>
                        <div className="min-w-0 flex-1">{who.has(e.player) && <Who p={who.get(e.player)!} />}</div>
                        <b className="shrink-0">{e.text}</b>
                        <span className="w-9 shrink-0 text-right text-xs text-amber-300" title={plural(e.points, "point")}>+{e.points}</span>
                      </div>
                      <div className="ml-7 mt-1 h-1.5 overflow-hidden rounded bg-neutral-800" aria-hidden="true">
                        <i className="block h-full bg-amber-500" style={{ width: `${(100 * e.value) / most}%` }} />
                      </div>
                      {e.detail && (
                        <p className="ml-7 mt-1 text-xs text-gray-400">
                          {e.href ? <Link href={e.href} className="hover:text-amber-300 hover:underline">{e.detail}</Link> : e.detail}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
      <p className="mt-6 max-w-3xl text-xs text-gray-500">
        You get a point for placing in a competition, plus one for each player you beat. Results can change until everyone&apos;s tracker has synced, and runs count in the week they started.
      </p>
    </main>
  );
}
