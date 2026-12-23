"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PERIODS, type PeriodKey, type StatGain, type StatPeriod } from "../lib/statPeriodTypes";
import { supabase } from "../lib/supabase";

// What went up in the last session, 7 or 30 days (2026-12-24, from the site
// review). Pinned statistics are kept in this browser and always show, even
// at zero.

const PINS = "wft-stat-pins";
const DEFAULT = ["Quests completed", "Creatures killed", "Total 5-player dungeons entered", "Total deaths", "Total Honorable Kills", "Fish caught"];
const listeners = new Set<() => void>();
const readPins = () => { try { return localStorage.getItem(PINS); } catch { return null; } };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
function savePins(l: string[]) {
  try { localStorage.setItem(PINS, JSON.stringify(l)); } catch { /* private window */ }
  listeners.forEach((f) => f());
}

const when = (t: number) => new Date(t * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function amount(n: number, money: boolean) {
  if (!money) return Math.round(n).toLocaleString("en-US");
  const c = Math.round(n * 10000);
  const [g, s] = [Math.floor(c / 10000), Math.floor((c % 10000) / 100)];
  return g ? `${g.toLocaleString("en-US")}g ${s}s` : s ? `${s}s` : `${c % 100}c`;
}

function Row({ r, compared, pinned, onPin }: { r: StatGain; compared: boolean; pinned: boolean; onPin: () => void }) {
  return (
    <li className="flex items-start gap-2 border-b border-neutral-700/60 py-1.5 text-sm">
      <button type="button" onClick={onPin} aria-pressed={pinned} aria-label={`${pinned ? "Unpin" : "Pin"} ${r.name}`} title={pinned ? "Unpin" : "Pin to the top"} className={pinned ? "text-amber-300" : "text-gray-500 hover:text-amber-300"}>
        {pinned ? "★" : "☆"}
      </button>
      <span className="min-w-0 flex-1 text-gray-200">{r.name}</span>
      <span className="shrink-0 text-right">
        <span className={`font-semibold ${r.gain ? "text-[#c9a566]" : "text-gray-500"}`}>{r.gain ? `+${amount(r.gain, r.money)}` : "0"}</span>
        {r.best ? (
          <span className="block text-xs text-gray-400">now {amount(r.to, r.money)}{r.who && `, ${r.who}`}</span>
        ) : compared && r.before !== null ? (
          <span className="block text-xs text-gray-400">{amount(r.before, r.money)} before</span>
        ) : null}
      </span>
    </li>
  );
}

export default function StatPeriods({ userId, characterId, characters }: { userId: string; characterId?: string; characters?: { id: string; name: string }[] }) {
  const [period, setPeriod] = useState<PeriodKey>("7");
  const [chosen, setChosen] = useState("");
  const [all, setAll] = useState(false);
  const [got, setGot] = useState<{ url: string; view: StatPeriod | null; error: string | null } | null>(null);
  const character = characterId ?? chosen;
  const url = `/api/statistics?user=${userId}&period=${period}${character ? `&character=${character}` : ""}`;

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        const res = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
        const json = await res.json();
        if (live) setGot({ url, view: res.ok ? json : null, error: res.ok ? null : (json.error ?? "That didn't work.") });
      } catch {
        if (live) setGot({ url, view: null, error: "Couldn't reach the site. Try again in a minute." });
      }
    })();
    return () => { live = false; };
  }, [url]);

  const raw = useSyncExternalStore(subscribe, readPins, () => null);
  const pins = useMemo<string[]>(() => {
    try { const l = raw ? JSON.parse(raw) : null; return Array.isArray(l) ? l.filter((x) => typeof x === "string") : DEFAULT; } catch { return DEFAULT; }
  }, [raw]);
  const toggle = (name: string) => savePins(pins.includes(name) ? pins.filter((p) => p !== name) : [...pins, name]);

  const ready = got?.url === url;
  const view = ready ? got.view : null;
  const label = PERIODS.find((p) => p.key === period)!.label;
  const top: StatGain[] = view ? pins.map((name, i) => view.rows.find((r) => r.name === name) ?? { id: -1 - i, name, category: "", money: false, gain: 0, before: null, best: false, to: 0, who: null }) : [];
  const rest = view ? view.rows.filter((r) => r.gain > 0 && !pins.includes(r.name)) : [];
  const groups = [...new Set(rest.map((r) => r.category))];

  return (
    <section className="rounded-md border border-neutral-700 bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg">What&apos;s changed</h2>
        {!characterId && characters && characters.length > 1 && (
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} aria-label="Character" className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm">
            <option value="">All characters</option>
            {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <div className="flex gap-1.5" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={`tab-btn px-3 py-1.5 text-sm ${period === p.key ? "tab-btn-active" : ""}`}>{p.label}</button>
          ))}
        </div>
      </div>

      {!ready ? (
        <p className="mt-3 text-sm text-gray-400">Loading…</p>
      ) : !view ? (
        <p className="mt-3 text-sm text-red-300">{got.error}</p>
      ) : view.hidden ? (
        <p className="mt-3 text-sm text-gray-400">This player keeps their activity private.</p>
      ) : view.since === null ? (
        <p className="mt-3 text-sm text-gray-400">No changes recorded yet. They&apos;re recorded each time the tracker syncs.</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-gray-400">
            {period === "session" && view.from && view.until ? `${view.who ? `${view.who}, ` : ""}${when(view.from)} to ${when(view.until)}. ` : ""}
            {view.compared ? `"Before" is the ${label} before that. ` : period === "session" ? "" : `Not enough history yet to compare with the ${label} before. `}
            Tracking since {day(view.since)}.
          </p>
          {top.length > 0 && (
            <ul className="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {top.map((r) => <Row key={r.name} r={r} compared={view.compared} pinned onPin={() => toggle(r.name)} />)}
            </ul>
          )}
          {rest.length === 0 ? (
            <p className="mt-3 text-sm text-gray-400">{top.some((r) => r.gain > 0) ? "Nothing else went up." : "Nothing went up in this time."}</p>
          ) : (
            <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-3 text-sm text-amber-300 hover:underline">
              {all ? "Show only pinned" : `Show ${rest.length} more that went up`}
            </button>
          )}
          {all && groups.map((g) => (
            <div key={g} className="mt-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{g || "Other"}</h3>
              <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                {rest.filter((r) => r.category === g).map((r) => <Row key={r.id} r={r} compared={view.compared} pinned={false} onPin={() => toggle(r.name)} />)}
              </ul>
            </div>
          ))}
          <p className="mt-3 text-xs text-gray-500">
            From each character&apos;s last sync. Counts are added up; for skills and &quot;highest&quot; stats the character who gained most shows.
            {view.owner ? " Only you can see the gold here." : " Gold only shows to the player."}
          </p>
        </>
      )}
    </section>
  );
}
