"use client";

import Link from "next/link";
import { useState } from "react";
import { standings } from "../../lib/runVotes";
import type { Votes } from "./useVotes";

const people = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export function VoteButtons({ place, votes }: { place: string; votes: Votes }) {
  if (!votes.view?.canVote) return null;
  const mine = votes.mine(place);
  const b = (as: "want" | "help", text: string) => (
    <button
      type="button"
      disabled={votes.busy}
      aria-pressed={mine === as}
      onClick={() => votes.set(place, mine === as ? null : as)}
      className={`tab-btn disabled:opacity-60 ${mine === as ? "tab-btn-active" : ""}`}
    >
      {text}
    </button>
  );
  return (
    <span className="flex flex-wrap gap-2 text-sm">
      {b("want", "I want this")}
      {b("help", "I can help")}
    </span>
  );
}

// What everyone's voted for tonight. Clicking a place opens its plan.
export default function VoteBox({ votes, places, planned, onOpen }: { votes: Votes; places: { name: string; raid: boolean }[]; planned: (place: string) => boolean; onOpen: (place: string) => void }) {
  const [other, setOther] = useState("");
  const { view } = votes;
  const list = view ? standings(view) : [];
  const leaders = list.filter((s) => s.leads);
  const quiet = view?.voters.filter((v) => !view.votes.some((x) => x.user === v.id)).map((v) => v.name) ?? [];

  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4" aria-label="Tonight's vote">
      <h2 className="text-lg font-bold">Tonight&apos;s vote</h2>
      {votes.signedOut ? (
        <p className="mt-2 text-sm text-gray-400">
          <Link href="/login" className="text-amber-200 hover:underline">
            Log in
          </Link>{" "}
          to see the votes and add yours.
        </p>
      ) : !view ? (
        !votes.error && <p className="mt-2 text-sm text-gray-400">Loading the votes...</p>
      ) : !view.canVote ? (
        <p className="mt-2 text-sm text-gray-400">You need a level 60 character on the site to vote.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-gray-400">
            {list.length === 0
              ? "No votes yet. Pick a place below and press “I want this”."
              : leaders.length > 1
                ? `It's a tie between ${people(leaders.map((s) => s.place))}.`
                : leaders.length
                  ? `${leaders[0].place} is in front.`
                  : "Offers to help so far, but nobody has picked where they want to go."}
            {list.length > 0 && quiet.length > 0 ? ` ${people(quiet)} ${quiet.length === 1 ? "hasn't" : "haven't"} voted yet.` : ""}
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {list.map((s) => (
              <li key={s.place} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded border px-3 py-2 ${s.leads ? "border-amber-500/60 bg-neutral-800" : "border-neutral-800"}`}>
                <span className="min-w-0">
                  {planned(s.place) ? (
                    <button type="button" onClick={() => onOpen(s.place)} className="text-left font-semibold text-gray-100 hover:underline">
                      {s.place}
                    </button>
                  ) : (
                    <span className="font-semibold text-gray-100">{s.place}</span>
                  )}
                  <span className="block text-xs text-gray-400">
                    {[s.want.length ? `${people(s.want)} ${s.want.length === 1 ? "wants" : "want"} this` : "", s.help.length ? `${people(s.help)} can help` : ""].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <VoteButtons place={s.place} votes={votes} />
              </li>
            ))}
          </ul>
          <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-400">
            Somewhere else
            <select value={other} onChange={(e) => setOther(e.target.value)} className="min-w-0 max-w-full rounded border border-neutral-600 bg-neutral-900 px-2 py-1 text-gray-200">
              <option value="">Choose a place</option>
              {[false, true].map((raid) => (
                <optgroup key={String(raid)} label={raid ? "Raids" : "Dungeons"}>
                  {places
                    .filter((p) => p.raid === raid && !list.some((s) => s.place === p.name))
                    .map((p) => (
                      <option key={p.name}>{p.name}</option>
                    ))}
                </optgroup>
              ))}
            </select>
            <button
              type="button"
              disabled={!other || votes.busy}
              onClick={() => {
                votes.set(other, "want");
                setOther("");
              }}
              className="tab-btn disabled:opacity-40"
            >
              Vote for it
            </button>
          </label>
          <p className="mt-3 text-xs text-gray-500">Votes clear at 6 am Adelaide time. Only people in the planner can see them.</p>
        </>
      )}
      {votes.error ? (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {votes.error}
        </p>
      ) : null}
    </section>
  );
}
