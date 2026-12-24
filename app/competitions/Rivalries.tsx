"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DAYS, KIND_NAME, KINDS, say, where, type RivalKind, type RivalRow, type RivalView } from "../../lib/rivalries";
import { supabase } from "../../lib/supabase";
import LocalTime from "../LocalTime";

type Answer = { ok: true; data: RivalView } | { ok: false; signedOut: boolean; error: string };
async function call(method: "GET" | "POST" | "DELETE" = "GET", body?: unknown): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "" };
  try {
    const res = await fetch("/api/rivalries", { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

const RULE: Record<RivalKind, string> = {
  clear: "They need a quicker full clear, in a run you weren't in.",
  dps: "They need more DPS on a kill of the same boss, as a damage dealer.",
  parse: "They need a higher Warcraft Logs parse on the same boss.",
  farm: "They need a saved farming trip of 15 minutes or more that pays better. Only you two can see it.",
};
const SHOWN = 6;

// Challenges between friends, at the top of Weekly Competitions
export default function Rivalries() {
  const [view, setView] = useState<RivalView | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const [all, setAll] = useState(false);
  const [to, setTo] = useState("");
  const [kind, setKind] = useState<RivalKind>("clear");
  const [what, setWhat] = useState("");
  const [days, setDays] = useState<number>(7);

  const take = (a: Answer) => {
    if (a.ok) setView(a.data);
    setSignedOut(!a.ok && a.signedOut);
    setError(a.ok ? "" : a.error);
    return a.ok;
  };
  useEffect(() => {
    let alive = true;
    call().then((a) => alive && take(a));
    return () => { alive = false; };
  }, []);

  const friends = useMemo(() => view?.players.filter((p) => p.id !== view.me) ?? [], [view]);
  const rival = friends.some((p) => p.id === to) ? to : (friends[0]?.id ?? "");
  // What this friend hasn't beaten yet comes first
  const offers = (view?.offers ?? []).filter((o) => o.kind === kind).sort((a, b) => Number(a.beaten.includes(rival)) - Number(b.beaten.includes(rival)));
  const offer = offers.find((o) => o.what === what) ?? offers[0];
  const name = (id: string) => (id === view?.me ? "You" : (view?.players.find((p) => p.id === id)?.name ?? "Unknown"));
  const send = async (method: "POST" | "DELETE", body: unknown) => {
    setBusy(true);
    const ok = take(await call(method, body));
    setBusy(false);
    if (ok && method === "POST") setMaking(false);
  };
  const field = "min-w-0 max-w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100";

  return (
    <section id="rivalries" className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Rivalries</h2>
        {view?.canPlay && friends.length > 0 && <button type="button" aria-expanded={making} onClick={() => setMaking(!making)} className="tab-btn">{making ? "Close" : "Challenge a friend"}</button>}
      </div>
      <p className="mt-1 text-xs text-gray-400">Stake one of your best results and dare a friend to beat it. The site checks their runs and settles it by itself.</p>
      {error && <p role="status" className="mt-2 text-sm text-red-300">{error}</p>}
      {signedOut ? (
        <p className="mt-3 text-sm text-gray-300"><Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to see and send challenges.</p>
      ) : !view ? (
        !error && <p className="mt-3 text-sm text-gray-400">Loading challenges...</p>
      ) : !view.canPlay ? (
        <p className="mt-3 text-sm text-gray-300">Challenges need a character on the site, and an account that shares its activity.</p>
      ) : (
        <>
          {making && (
            <form className="mt-3 rounded border border-neutral-700 bg-neutral-800/70 p-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (offer) send("POST", { to: rival, kind, what: offer.what, days }); }}>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Friend" value={rival} onChange={(e) => setTo(e.target.value)} className={field}>{friends.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <select aria-label="Kind of challenge" value={kind} onChange={(e) => { setKind(e.target.value as RivalKind); setWhat(""); }} className={field}>{KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</select>
                {kind !== "farm" && offers.length > 0 && (
                  <select aria-label="Your result" value={offer?.what} onChange={(e) => setWhat(e.target.value)} className={field}>
                    {offers.map((o) => <option key={o.what} value={o.what}>{o.what.replace("|dps", "").replace("|hps", " (healing)")}: {say(o.kind, o.value)}{o.beaten.includes(rival) ? " (already beaten)" : ""}</option>)}
                  </select>
                )}
                <select aria-label="Time limit" value={days} onChange={(e) => setDays(Number(e.target.value))} className={field}>{DAYS.map((d) => <option key={d} value={d}>{d} days</option>)}</select>
              </div>
              {!offer ? (
                <p className="mt-2 text-gray-300">{kind === "farm" ? "Save a farming trip of 15 minutes or more in game first." : kind === "parse" && !view.parses ? "Parses couldn't be loaded right now." : "You don't have a result like that yet."}</p>
              ) : (
                <>
                  <p className="mt-2 text-gray-200">{name(rival)} has {days} days to beat your {say(kind, offer.value)} {where({ kind, what: offer.what })} ({offer.who}). {RULE[kind]}</p>
                  {offer.beaten.includes(rival) ? <p className="mt-1 text-amber-200">{name(rival)} has already done better than that, so pick another.</p> : <button type="submit" disabled={busy} className="tab-btn tab-btn-active mt-2 disabled:opacity-60">{busy ? "Sending..." : "Send challenge"}</button>}
                  {kind !== "farm" && <Link href={`/brag?${new URLSearchParams({ user: view.me, kind, what: offer.what })}`} className="ml-3 text-amber-300 hover:underline">Card</Link>}
                </>
              )}
            </form>
          )}
          {view.rows.length === 0 ? <p className="mt-3 text-sm text-gray-400">No challenges yet.</p> : (
            <ul className="mt-3 grid gap-2 lg:grid-cols-2">{(all ? view.rows : view.rows.slice(0, SHOWN)).map((r) => <Item key={r.id} r={r} me={view.me} name={name} busy={busy} drop={() => send("DELETE", { id: r.id })} />)}</ul>
          )}
          {view.rows.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm text-amber-300 hover:underline">{all ? "Show fewer" : `Show all ${view.rows.length}`}</button>}
        </>
      )}
    </section>
  );
}

function Item({ r, me, name, busy, drop }: { r: RivalRow; me: string; name: (id: string) => string; busy: boolean; drop: () => void }) {
  const [sure, setSure] = useState(false);
  const running = r.state === "open" || r.state === "unknown";
  const [tag, look] = r.state === "beaten" ? [`${name(r.to)} won`, "text-emerald-300"] : r.state === "held" ? [`${name(r.from)} held on`, "text-amber-300"] : r.state === "declined" ? ["Turned down", "text-gray-400"] : ["Running", "text-sky-300"];
  return (
    <li className="rounded border border-neutral-700 bg-neutral-800 p-3 text-sm">
      <p className="flex items-baseline justify-between gap-3"><b className="min-w-0">{name(r.from)} against {r.to === me ? "you" : name(r.to)}</b><span className={`shrink-0 text-xs font-bold ${look}`}>{tag}</span></p>
      <p className="mt-0.5 text-gray-200">Beat {say(r.kind, r.mark)} {where(r)}</p>
      <p className="mt-0.5 text-xs text-gray-400">
        {r.best ? <>Best try: {r.best.href ? <Link href={r.best.href} className="text-amber-200 hover:underline">{say(r.kind, r.best.value)}</Link> : say(r.kind, r.best.value)} ({r.best.detail})</> : r.state === "unknown" ? "Their results couldn't be read just now" : r.state === "declined" ? "" : "No tries yet"}
      </p>
      <p className="mt-0.5 flex items-center justify-between gap-3 text-xs text-gray-400">
        <span>{running ? "Ends" : r.state === "held" ? "Ended" : "Sent"} <LocalTime iso={new Date((running || r.state === "held" ? r.end : r.at) * 1000).toISOString()} opts={{ weekday: "short", day: "numeric", month: "short", ...(running ? { hour: "numeric", minute: "2-digit" } : {}) }} /></span>
        {running && (r.from === me || r.to === me) && <button type="button" disabled={busy} onClick={() => (sure ? drop() : setSure(true))} className="text-amber-300 hover:underline disabled:opacity-50">{sure ? "Press again to confirm" : r.from === me ? "Withdraw" : "Turn down"}</button>}
      </p>
    </li>
  );
}
