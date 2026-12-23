"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { FarmView } from "../lib/farming";
import type { PlannerData } from "../lib/goalTypes";
import type { PrepView } from "../lib/raidPrep";
import type { VoteView } from "../lib/runVotes";
import { loadPlanner } from "./dashboard/plannerData";
import { TIMES, tonight, WANTS, type Want } from "./dashboard/tonightPlan";
import type { DashboardData, DashboardParse } from "./dashboard/types";
import { loadFarm } from "./farming/api";
import { mins } from "./planner/planning";
import { callVotes } from "./planner/useVotes";
import { callRaids } from "./raids/api";

const tab = (on: boolean) => `tab-btn ${on ? "tab-btn-active" : ""}`;

type Mine = { farm: FarmView | null; votes: VoteView | null; raids: PrepView | null; now: number };

// The dashboard's first question answered: what's most worth doing with the
// time you've got (2026-12-23; goals and ranking 2026-12-24). `characterId`
// is the one picked there. Shows nothing until that character is level 60,
// since every goal it works from is an endgame one.
export default function Tonight({ characterId, market, parse }: { characterId: string; market: DashboardData["market"]; parse: DashboardParse | null }) {
  const [data, setData] = useState<PlannerData | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  const [minutes, setMinutes] = useState<number>(60);
  const [want, setWant] = useState<Want>("any");

  useEffect(() => {
    let alive = true;
    loadPlanner().then((d) => alive && setData(d), () => alive && setFailed(true));
    // Each is left out if it can't be had; the rest still stands
    Promise.all([loadFarm(), callVotes(), callRaids("GET", undefined, true)]).then(
      ([f, v, r]) => alive && setMine({ farm: f.ok ? f.data : null, votes: v.ok ? v.data : null, raids: r.ok ? r.data : null, now: Date.now() / 1000 })
    );
    return () => {
      alive = false;
    };
  }, []);

  const me = data?.people.find((p) => p.id === characterId) ?? null;
  const ideas = useMemo(() => (data && me && mine ? tonight({ me, data, minutes, market, parse, ...mine }, want) : null), [data, me, mine, minutes, market, parse, want]);

  if (failed) return <p className="text-sm text-gray-400">Couldn&apos;t load tonight&apos;s suggestions.</p>;
  if (data && !me) return null;
  if (!ideas) return <section className="h-56 animate-pulse rounded-lg border border-neutral-700 bg-neutral-900/60" aria-label="Loading suggestions" />;

  return (
    <section className="rounded-lg border border-amber-700/60 bg-neutral-900/85 p-4">
      <h2 className="text-xl font-bold">Tonight</h2>
      <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-x-8">
        <Pick label="I have">
          {TIMES.map((t) => (
            <button key={t.minutes} type="button" className={tab(minutes === t.minutes)} aria-pressed={minutes === t.minutes} title={t.minutes === 300 ? "Counted as 5 hours" : undefined} onClick={() => setMinutes(t.minutes)}>
              {t.name}
            </button>
          ))}
        </Pick>
        <Pick label="I want to">
          {WANTS.map((w) => (
            <button key={w.id} type="button" className={tab(want === w.id)} aria-pressed={want === w.id} onClick={() => setWant(w.id)}>
              {w.id === "any" ? "Do anything" : w.name}
            </button>
          ))}
        </Pick>
      </div>

      {ideas.length ? (
        <ol className="mt-4 divide-y divide-neutral-800">
          {ideas.map((x, n) => (
            <li key={x.key} className="grid grid-cols-1 gap-x-5 gap-y-1 py-3 sm:grid-cols-[minmax(0,1.6fr)_7rem_minmax(0,1fr)_7rem] sm:items-start">
              <div className="min-w-0">
                <h3 className={n === 0 ? "text-lg font-bold text-amber-200" : "font-bold"}>{x.title}</h3>
                <p className="mt-0.5 text-sm text-gray-400">{x.why}</p>
              </div>
              <p className="text-sm text-gray-200">
                {x.quick ? "A quick stop" : x.secs === null ? "Time unknown" : mins(x.secs)}
                {x.long && <span className="block text-xs text-amber-300">Longer than you have</span>}
              </p>
              <p className={`text-sm font-semibold ${x.copper !== null ? "text-emerald-300" : "text-gray-100"}`}>
                {x.gain}
                {x.estimate && <span className="block text-xs font-normal text-gray-400">estimate</span>}
              </p>
              <p className="text-sm sm:text-right">
                {x.href && <Link href={x.href} className="font-semibold text-amber-300 hover:underline">{x.link}</Link>}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-gray-300">Nothing to suggest for that right now. Try another goal.</p>
      )}

      {want === "gold" && !ideas.some((x) => x.key.startsWith("farm|")) && (
        <p className="mt-2 text-sm text-gray-400">
          No farming trips to go by yet. Track one with <code>/gold track</code> and press Save trip, and places you farm will be ranked here.
        </p>
      )}
      {want === "friends" && !mine?.votes?.votes.length && (
        <p className="mt-2 text-sm text-gray-400">
          Nobody has voted for tonight yet, so this only knows what everyone needs. <Link href="/planner" className="text-amber-300 hover:underline">Vote in the Group Planner</Link>
        </p>
      )}
      {want === "parses" && parse?.state === "unavailable" && <p className="mt-2 text-sm text-gray-400">Warcraft Logs isn&apos;t answering, so your weakest bosses can&apos;t be shown right now.</p>}
    </section>
  );
}

const Pick = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
    <span className="w-full text-sm text-gray-400 sm:w-auto">{label}</span>
    {children}
  </div>
);
