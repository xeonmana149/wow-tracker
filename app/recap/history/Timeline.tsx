"use client";

import Link from "next/link";
import { useState } from "react";
import { HISTORY_KINDS, type HistoryEvent, type HistoryKind } from "../../../lib/groupHistoryTypes";

const PAGE = 40;
const ZONE = "Australia/Adelaide"; // the same on the server and in every browser
const dayOf = (t: number) => new Date(t * 1000).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: ZONE });
const DOT: Record<HistoryKind, string> = { first: "bg-emerald-400", raid: "bg-red-400", level: "bg-amber-300", drop: "bg-purple-400", skill: "bg-sky-400", legacy: "bg-orange-400", milestone: "bg-yellow-200", joined: "bg-gray-300" };

export default function Timeline({ events, players }: { events: HistoryEvent[]; players: { id: string; name: string }[] }) {
  const [kind, setKind] = useState<"big" | "all" | HistoryKind>("big");
  const [who, setWho] = useState("");
  const [n, setN] = useState(PAGE);
  const rows = events.filter((e) => (kind === "big" ? e.big : kind === "all" || e.kind === kind) && (!who || e.who.includes(who)));
  const days: { day: string; list: HistoryEvent[] }[] = [];
  for (const e of rows.slice(0, n)) {
    const day = dayOf(e.t);
    if (days[days.length - 1]?.day === day) days[days.length - 1].list.push(e);
    else days.push({ day, list: [e] });
  }
  const field = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-gray-100";
  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Timeline</h2>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Show" value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setN(PAGE); }} className={field}>
            <option value="big">Highlights</option>
            <option value="all">Everything</option>
            {Object.entries(HISTORY_KINDS).filter(([k]) => events.some((e) => e.kind === k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select aria-label="Player" value={who} onChange={(e) => { setWho(e.target.value); setN(PAGE); }} className={field}>
            <option value="">Everyone</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>
      {rows.length === 0 && <p className="mt-3 text-sm text-gray-400">Nothing like that yet.</p>}
      <ol className="mt-3 flex flex-col gap-4">
        {days.map((d) => (
          <li key={d.day}>
            <h3 className="text-xs font-bold text-gray-400">{d.day}</h3>
            <ul className="mt-1.5 flex flex-col gap-2 border-l border-neutral-700 pl-4">
              {d.list.map((e, i) => (
                <li key={i} className="relative text-sm">
                  <span className={`absolute -left-[21px] top-1.5 h-2 w-2 rounded-full ${DOT[e.kind]}`} title={HISTORY_KINDS[e.kind]} />
                  <span className={e.big ? "text-gray-100" : "text-gray-300"}>{e.href ? <Link href={e.href} className="hover:text-amber-300 hover:underline">{e.text}</Link> : e.text}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {rows.length > n && <button type="button" onClick={() => setN(n + PAGE)} className="tab-btn mt-4">Show older ({rows.length - n})</button>}
    </section>
  );
}
