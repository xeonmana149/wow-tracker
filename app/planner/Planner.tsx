"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import GameIcon from "../GameIcon";
import GoalNext from "../GoalNext";
import { GearScoreText } from "../Look";
import AddToList from "../auction/AddToList";
import { Money } from "../auction/ui";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { ROLE_LABEL, type Role } from "../../lib/runRole";
import type { Person, PlannerData } from "../../lib/goalTypes";
import VoteBox, { VoteButtons } from "./VoteBox";
import { useVotes, type Votes } from "./useVotes";
import { helpCount, options, stillNeed, timeNote, type Kind, type Minutes, type Option } from "./planning";
import { Chance, MarkKey } from "../SourceMark";

export type PlannerStart = { time?: string; who?: string; kind?: string; place?: string; roles?: string };

const TIMES: { v: Minutes; label: string }[] = [
  { v: 30, label: "30 min" },
  { v: 60, label: "60 min" },
  { v: 90, label: "90+ min" },
];

const tab = (on: boolean) => `tab-btn ${on ? "tab-btn-active" : ""}`;

export default function Planner({ data, start, places }: { data: PlannerData; start: PlannerStart; places: { name: string; raid: boolean }[] }) {
  const votes = useVotes();
  const [minutes, setMinutes] = useState<Minutes>(start.time === "30" ? 30 : start.time === "60" ? 60 : 90);
  const [kind, setKind] = useState<Kind>(() => {
    if (start.kind === "raids") return "raids";
    const at = data.people.flatMap((p) => p.goals).find((g) => g.at && g.at.place === start.place)?.at;
    return at?.raid ? "raids" : "dungeons";
  });
  const [out, setOut] = useState<Set<string>>(() => {
    const who = start.who?.split(",").filter(Boolean);
    return new Set(who?.length ? data.people.filter((p) => !who.includes(p.id)).map((p) => p.id) : []);
  });
  const [roles, setRoles] = useState<Record<string, Role>>(() => {
    const given = (start.roles ?? "").split(",").filter(Boolean);
    const here = data.people.filter((p) => !out.has(p.id));
    return Object.fromEntries(
      data.people.map((p) => {
        const r = given[here.indexOf(p)] as Role | undefined;
        return [p.id, r && p.canBe.includes(r) ? r : p.roles[0]];
      })
    );
  });
  const [place, setPlace] = useState<string | null>(start.place ?? null);
  const [copied, setCopied] = useState("");

  const here = useMemo(() => data.people.filter((p) => !out.has(p.id)), [data.people, out]);
  const list = useMemo(() => options(data, here, minutes, kind), [data, here, minutes, kind]);
  const picked = list.find((o) => o.place === place) ?? list[0] ?? null;

  // The link always opens what's on screen, so it can be sent to friends
  useEffect(() => {
    const q = new URLSearchParams();
    if (minutes !== 90) q.set("time", String(minutes));
    if (kind === "raids") q.set("kind", kind);
    if (out.size) q.set("who", here.map((p) => p.id).join(","));
    if (here.some((p) => roles[p.id] !== p.roles[0])) q.set("roles", here.map((p) => roles[p.id]).join(","));
    if (place) q.set("place", place);
    const s = q.toString();
    window.history.replaceState(window.history.state, "", `/planner${s ? `?${s}` : ""}`);
  }, [minutes, kind, out, here, roles, place]);

  // A voted place opens its plan, switching to raids or dungeons for it
  const kindOf = (name: string): Kind => (places.find((p) => p.name === name)?.raid ? "raids" : "dungeons");
  const planned = (name: string) => options(data, here, minutes, kindOf(name)).some((o) => o.place === name);
  function open(name: string) {
    setKind(kindOf(name));
    setPlace(name);
  }

  function surprise() {
    const pool = list.filter((o) => o.fit !== "long" && o.place !== picked?.place);
    if (pool.length) setPlace(pool[Math.floor(Math.random() * pool.length)].place);
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied("Couldn't copy");
    }
    setTimeout(() => setCopied(""), 2000);
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
        <h2 className="text-lg font-bold">Who&apos;s on?</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
          {data.people.map((p) => {
            const inIt = !out.has(p.id);
            return (
              <li key={p.id} className={`rounded border p-3 ${inIt ? "border-amber-500/50 bg-neutral-800" : "border-neutral-800 opacity-60"}`}>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inIt}
                    onChange={() => {
                      const n = new Set(out);
                      if (inIt) n.add(p.id);
                      else n.delete(p.id);
                      setOut(n);
                    }}
                    className="h-4 w-4"
                  />
                  <GameIcon src={characterAvatarUrl(p.id)} name={classIcon(p.cls)} label={p.cls} size={32} round />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{p.name}</span>
                    <span className="block truncate text-xs text-gray-400">
                      {p.owner} · {p.spec} {p.cls}
                      <GearScoreText id={p.id} before=" · " />
                    </span>
                  </span>
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-400">
                  <label className="flex items-center gap-1">
                    Tonight as
                    <select
                      value={roles[p.id]}
                      onChange={(e) => setRoles({ ...roles, [p.id]: e.target.value as Role })}
                      className="rounded border border-neutral-600 bg-neutral-900 px-1.5 py-0.5 text-gray-200"
                    >
                      {p.canBe.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {p.from ? (
                    <span title={p.from === "set" ? `They haven't made a Pre-BiS list, so this goes by ${p.setName}` : "Their own Pre-BiS list"}>
                      {p.worn}/{p.total} {p.from === "list" ? "Pre-BiS" : "of a suggested set"}
                    </span>
                  ) : (
                    <span>No gear goals</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {TIMES.map((t) => (
            <button key={t.v} type="button" className={tab(minutes === t.v)} aria-pressed={minutes === t.v} onClick={() => setMinutes(t.v)}>
              {t.label}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-neutral-700" aria-hidden="true" />
          {(["dungeons", "raids"] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={tab(kind === k)}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setPlace(null);
              }}
            >
              {k === "dungeons" ? "Dungeons" : "Raids"}
            </button>
          ))}
          <button type="button" onClick={surprise} disabled={list.length < 2} className="tab-btn ml-auto disabled:opacity-40">
            Surprise us
          </button>
        </div>
      </section>

      <VoteBox votes={votes} places={places} planned={planned} onOpen={open} />

      {here.length === 0 ? (
        <p className="text-gray-400">Tick at least one person.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
            <h2 className="text-lg font-bold">Where to go</h2>
            {list.length === 0 ? (
              <p className="mt-2 text-sm text-gray-400">
                Nobody ticked needs anything from {kind === "raids" ? "a raid" : "a dungeon"} that the site knows the source of.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {list.map((o) => (
                  <li key={o.place}>
                    <button
                      type="button"
                      onClick={() => setPlace(o.place)}
                      aria-pressed={picked?.place === o.place}
                      className={`w-full rounded border px-3 py-2 text-left ${picked?.place === o.place ? "border-amber-500/60 bg-neutral-800" : "border-neutral-800 bg-neutral-900 hover:bg-neutral-800"}`}
                    >
                      <span className="block font-semibold text-gray-100">{o.place}</span>
                      <span className="block text-xs text-gray-400">
                        Helps {o.helps.map((h) => h.person.owner).join(", ")} · {helpCount(o)}
                        {o.fit === "long" ? <span className="text-amber-300"> · too long for {minutes} min</span> : null}
                        {o.fit === "unknown" ? " · time unknown" : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {picked ? <Plan o={picked} here={here} roles={roles} minutes={minutes} onCopy={copy} copied={copied} votes={places.some((p) => p.name === picked.place) ? votes : null} /> : null}
        </div>
      )}

      {here.length ? <Meanwhile here={here} /> : null}

      <MarkKey show={["forever", "classic"]} />
      <p className="text-xs text-gray-500">
        Kills count logged runs only. The site doesn&apos;t know about raid lockouts.
        {data.house ? ` Prices are from the ${data.house}.` : ""}
      </p>
    </div>
  );
}

function Plan({ o, here, roles, minutes, onCopy, copied, votes }: { o: Option; here: Person[]; roles: Record<string, Role>; minutes: Minutes; onCopy: (t: string, w: string) => void; copied: string; votes: Votes | null }) {
  const need = o.raid ? "" : stillNeed(here.map((p) => roles[p.id]));
  const support = here.filter((p) => !o.helps.some((h) => h.person.id === p.id));
  const text = [
    `${o.place}`,
    ...here.map((p) => `${p.name} (${ROLE_LABEL[roles[p.id]].toLowerCase()})`),
    need ? `Still need: ${need}` : "",
    "",
    ...o.helps.map((h) => `${h.person.name} wants: ${[...h.goals.map((g) => `${g.name}${g.at?.boss ? ` from ${g.at.boss}` : ""}`), ...(h.step ? [`${h.step.name} (Onyxia attunement)`] : [])].join(", ")}`),
    o.contested.length ? `Sort out first: more than one of us needs ${o.contested.join(", ")}` : "",
    timeNote(o, minutes),
  ]
    .filter((l, i) => l || i === here.length + 2)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">{o.place}</h2>
        {votes ? <VoteButtons place={o.place} votes={votes} /> : null}
      </div>
      <p className="mt-1 text-sm text-gray-300">{timeNote(o, minutes)}.</p>
      {o.stats && o.stats.wipes > 0 ? (
        <p className="text-sm text-gray-400">
          {o.stats.wipes} boss {o.stats.wipes === 1 ? "wipe" : "wipes"} over {o.stats.runs} logged {o.stats.runs === 1 ? "run" : "runs"}.
        </p>
      ) : null}
      <p className="mt-2 text-sm">
        {o.raid ? (
          <span className="text-gray-400">A raid: you&apos;ll need to fill the rest of the group.</span>
        ) : need ? (
          <>
            <span className="text-gray-400">Still need: </span>
            <span className="font-semibold text-amber-200">{need}</span>
          </>
        ) : (
          <span className="text-emerald-300">Every role is covered.</span>
        )}
      </p>
      <ul className="mt-3 flex flex-col gap-3">
        {o.helps.map(({ person, goals, step }) => (
          <li key={person.id}>
            <h3 className="text-sm font-bold">{person.name}</h3>
            {person.from === "set" && goals.length ? <p className="text-xs text-gray-500">No list of their own, so from a suggested set: {person.setName}</p> : null}
            <ul className="mt-1 flex flex-col gap-1">
              {step ? (
                <li className="rounded bg-neutral-800/70 px-2 py-1 text-sm">
                  <Link href={`/character/${person.id}`} className="font-semibold text-amber-200 hover:underline">
                    {step.name}
                  </Link>
                  <span className="block text-xs text-gray-400">
                    {step.last ? "Last step of the Onyxia attunement" : "Onyxia attunement"}. {step.todo}
                  </span>
                </li>
              ) : null}
              {goals.map((g) => (
                <li key={`${g.slot}-${g.itemId}`} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded bg-neutral-800/70 px-2 py-1 text-sm">
                  <Link href={`/auction/item/${g.itemId}`} style={{ color: g.color ?? undefined }} className="hover:underline">
                    {g.name}
                  </Link>
                  <span className="text-xs text-gray-400">
                    {g.at?.boss ?? `quest: ${g.at?.quest}`}
                    {g.at?.chance ? <> · <Chance text={`${g.at.chance >= 10 ? Math.round(g.at.chance) : +g.at.chance.toFixed(1)}%`} forever={g.at.forever} /></> : null}
                    {g.at?.kills != null ? ` · ${g.at.kills} ${g.at.kills === 1 ? "kill" : "kills"}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {o.contested.length ? <p className="mt-3 text-sm text-amber-300">More than one of you needs {o.contested.join(", ")}. Agree who rolls before you go.</p> : null}
      {support.length ? <p className="mt-3 text-sm text-gray-400">{support.map((p) => p.name).join(" and ")} would be helping out.</p> : null}
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <button type="button" onClick={() => onCopy(text, "Plan copied")} className="rounded bg-red-700 px-3 py-1.5">
          Copy the plan
        </button>
        <button type="button" onClick={() => onCopy(window.location.href, "Link copied")} className="tab-btn">
          Copy link
        </button>
        <Link href={o.guide} className="tab-btn">
          Bosses and loot
        </Link>
        <span role="status" className="self-center text-xs text-emerald-300">
          {copied}
        </span>
      </div>
    </section>
  );
}

// Things that don't need a group
function Meanwhile({ here }: { here: Person[] }) {
  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <h2 className="text-lg font-bold">Without a group</h2>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {here.map((p) => (
          <div key={p.id} className="min-w-0">
            <h3 className="text-sm font-bold">{p.name}</h3>
            <Solo p={p} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Solo({ p }: { p: Person }) {
  const gear = p.goals.filter((g) => g.vendor || g.buy || g.craft?.crafters.length).slice(0, 4);
  if (!gear.length && !p.crafts.length && !p.skills.length) return <p className="mt-1 text-sm text-gray-400">Nothing to suggest right now.</p>;
  return (
    <ul className="mt-2 flex flex-col gap-2 text-sm">
      {gear.map((g) => (
        <li key={`${g.slot}-${g.itemId}`} className="rounded bg-neutral-800/70 px-2 py-1.5">
          <Link href={`/auction/item/${g.itemId}`} style={{ color: g.color ?? undefined }} className="hover:underline">
            {g.name}
          </Link>
          <GoalNext action={{ ...g, at: null }} buy purse={p.purse} />
        </li>
      ))}
      {p.crafts.slice(0, 2).map((c) => (
        <li key={c.recipeId} className="rounded bg-neutral-800/70 px-2 py-1.5">
          Craft and sell{" "}
          <Link href={`/auction/item/${c.itemId}`} style={{ color: c.color }} className="hover:underline">
            {c.name}
          </Link>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-400">
            costs <Money c={c.cost} /> · about <Money c={c.profit} sign /> each
            <AddToList kind="recipe" id={c.recipeId} label="Add materials to list" />
          </span>
        </li>
      ))}
      {p.skills
        .filter((s) => s.skill >= 100)
        .slice(0, 2)
        .map((s) => (
          <li key={s.name} className="px-2 text-gray-300">
            {s.name} {s.skill}/300, {300 - s.skill} to go
          </li>
        ))}
    </ul>
  );
}
