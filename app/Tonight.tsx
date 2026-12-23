"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MoneyDisplay } from "./MoneyIcons";
import GoalNext, { plannerHref } from "./GoalNext";
import { Solo } from "./planner/Planner";
import { options, timeNote, type Minutes } from "./planner/planning";
import type { PlannerData } from "../lib/goalTypes";

const tab = (on: boolean) => `tab-btn ${on ? "tab-btn-active" : ""}`;

// The dashboard's first question answered: what to do with the time you've
// got (2026-12-23, from the site review). `characterId` is the account's
// main. Shows nothing until that character is level 60, since every goal it
// works from is an endgame one.
export default function Tonight({ characterId }: { characterId: string }) {
  const [data, setData] = useState<PlannerData | null>(null);
  const [failed, setFailed] = useState(false);
  const [minutes, setMinutes] = useState<Minutes>(60);
  const [solo, setSolo] = useState(false);

  useEffect(() => {
    fetch("/api/planner")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="mt-4 text-sm text-gray-400">Couldn&apos;t load tonight&apos;s suggestions.</p>;
  if (!data) return <section className="mt-4 h-56 animate-pulse rounded-lg border border-neutral-700 bg-neutral-900/60" aria-label="Loading suggestions" />;
  const me = data.people.find((p) => p.id === characterId);
  if (!me) return null;

  // Everyone's needs count, but the run has to help this character
  const runs = options(data, data.people, minutes, "dungeons").filter((o) => o.helps.some((h) => h.person.id === me.id));
  // Nothing fits: the quickest of them, which says it runs over
  const best = runs.find((o) => o.fit !== "long") ?? [...runs].sort((a, b) => (a.stats?.median ?? 0) - (b.stats?.median ?? 0))[0] ?? null;
  const other = runs.filter((o) => o !== best)[0] ?? null;
  // What can be had for certain first: sold, crafted by a friend, then drops
  const sure = (g: (typeof me.goals)[number]) => (g.vendor ? 0 : g.craft?.crafters.length ? 1 : g.at ? 2 : 3);
  const next = me.goals
    .filter((g) => g.at || g.craft || g.buy || g.vendor)
    .sort((a, b) => sure(a) - sure(b))
    .slice(0, 4);

  return (
    <section className="mt-4 rounded-lg border border-amber-700/60 bg-neutral-900/85 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-xl font-bold">Tonight</h2>
        {([30, 60, 90] as const).map((m) => (
          <button key={m} type="button" className={tab(minutes === m)} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
            {m === 90 ? "90+ min" : `${m} min`}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-neutral-700" aria-hidden="true" />
        <button type="button" className={tab(!solo)} aria-pressed={!solo} onClick={() => setSolo(false)}>
          Group
        </button>
        <button type="button" className={tab(solo)} aria-pressed={solo} onClick={() => setSolo(true)}>
          Solo
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          {solo ? (
            <Solo p={me} />
          ) : best ? (
            <>
              <h3 className="text-2xl font-bold">{best.place}</h3>
              <p className="mt-1 text-sm text-gray-300">{timeNote(best, minutes)}.</p>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {best.helps.map((h) => (
                  <li key={h.person.id}>
                    <span className="text-gray-400">{h.person.id === me.id ? "You" : h.person.owner}: </span>
                    {h.goals.map((g, i) => (
                      <span key={g.itemId}>
                        {i ? ", " : ""}
                        <span style={{ color: g.color ?? undefined }}>{g.name}</span>
                      </span>
                    ))}
                    {h.person.from === "set" ? <span className="text-xs text-gray-500"> (suggested set)</span> : null}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <Link href={plannerHref(best.place)} className="rounded bg-red-700 px-3 py-1.5">
                  Plan this run
                </Link>
                {other ? (
                  <span className="text-gray-400">
                    or{" "}
                    <Link href={plannerHref(other.place)} className="text-amber-200 hover:underline">
                      {other.place}
                    </Link>
                    {other.fit === "long" ? " if you have longer" : ""}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-300">
              No dungeon the site knows of drops anything left on {me.name}&apos;s list.{" "}
              <Link href="/planner" className="text-amber-200 hover:underline">
                Open the group planner
              </Link>
            </p>
          )}
        </div>

        <div className="min-w-0 lg:border-l lg:border-neutral-700 lg:pl-5">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link href={`/character/${me.id}`} className="font-bold hover:underline">
              {me.name}
            </Link>
            <Link href={`/character/${me.id}#goals`} className="text-gray-300 hover:underline">
              {me.from === "list" ? `${me.worn}/${me.total} Pre-BiS equipped` : "No Pre-BiS list yet"}
            </Link>
            <span className="text-gray-400">
              <MoneyDisplay copper={me.gold} />
            </span>
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {next.map((g) => (
              <li key={`${g.slot}-${g.itemId}`}>
                <span className="text-sm" style={{ color: g.color ?? undefined }}>
                  {g.name}
                </span>
                <GoalNext action={g} buy />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
