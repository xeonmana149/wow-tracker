"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FARM_GOALS, farmSecs, inHand, MAX_ROUTE, MIN_SECS, perHour, routeOf, steady, type FarmChange, type FarmView, type PlaceRate, type Trip } from "../../lib/farming";
import { ItemIcon, Money } from "../auction/ui";
import { changeFarm, loadFarm } from "./api";
import { time, UnsavedLine } from "./Unsaved";
import SourceMark, { trust } from "../SourceMark";

const box = "rounded-lg border border-neutral-700 bg-neutral-900/80 p-4";
const field = "rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm";
const when = (t: number) => new Date(t * 1000).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function Farming() {
  const [view, setView] = useState<FarmView | null>(null);
  const [problem, setProblem] = useState<{ signedOut: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadFarm().then((a) => {
      if (!alive) return;
      if (a.ok) setView(a.data);
      else setProblem(a);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function change(c: FarmChange): Promise<boolean> {
    setBusy(true);
    const a = await changeFarm(c);
    setBusy(false);
    if (a.ok) setView(a.data);
    setProblem(a.ok ? null : a);
    return a.ok;
  }

  if (problem?.signedOut)
    return (
      <p className={`mt-4 ${box} text-gray-300`}>
        <Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to see your farming trips.
      </p>
    );
  return (
    <>
      {problem && <p role="alert" className="mt-4 rounded border border-red-500/50 bg-red-950/40 p-3 text-red-200">{problem.error}</p>}
      {view ? <View v={view} busy={busy} change={change} /> : !problem && <p className="mt-4 text-gray-400">Loading your trips...</p>}
    </>
  );
}

function HowTo({ setup }: { setup: boolean }) {
  return (
    <section className={`mt-4 ${box}`}>
      <h2 className="text-lg font-bold">Save your first trip</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-300">
        {!setup && <li>Get Forever Gold from the <Link href="/download" className="text-amber-300 hover:underline">download page</Link>.</li>}
        <li>In game, type <b>/gold track</b> and press <b>Start</b>.</li>
        <li>Farm one place for 20 to 30 minutes.</li>
        <li>Press <b>Save trip</b>. Stop only pauses it.</li>
        <li>Log out with the tracker app running. The trip shows up here.</li>
      </ol>
      <p className="mt-2 text-sm text-gray-400">Do the same place twice and it joins the ranking.</p>
    </section>
  );
}

function View({ v, busy, change }: { v: FarmView; busy: boolean; change: (c: FarmChange) => Promise<boolean> }) {
  return (
    <>
      {v.open.map((o) => (
        <p key={`${o.t}-${o.who}`} role="status" className="mt-4 rounded border border-amber-700/60 bg-amber-950/20 p-3 text-sm">
          <UnsavedLine o={o} /> On that character, type /gold track and press Save trip.
        </p>
      ))}
      {!v.trips.length && <HowTo setup={v.setup} />}
      {v.places.length > 0 && <Places list={v.places} />}
      {v.places.length > 1 && <Compare list={v.places} />}
      {v.sales.length > 0 && <Sold v={v} />}
      {v.trips.length > 0 && (
        <section className="mt-6" aria-label="Your trips">
          <h2 className="text-lg font-bold">Your trips</h2>
          <div className="mt-2 grid items-start gap-3 lg:grid-cols-2">
            {v.trips.map((t) => <TripCard key={`${t.key}-${t.tag.route}-${t.tag.goal}`} t={t} v={v} busy={busy} change={change} />)}
          </div>
        </section>
      )}
      <Friends v={v} busy={busy} change={change} />
    </>
  );
}

function Places({ list }: { list: PlaceRate[] }) {
  return (
    <section className="mt-6" aria-label="Best places">
      <h2 className="text-lg font-bold">Best places</h2>
      <p className="mt-1 text-sm text-gray-400">The middle trip&apos;s gold an hour, so one lucky drop doesn&apos;t decide it. &ldquo;Really made&rdquo; is coin plus what your loot sold for, less the auction house&apos;s cut, deposits and what you spent at vendors.</p>
      <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((p) => (
          <li key={`${p.place}|${p.route}`} className={box}>
            <b>{p.place}</b>
            {p.route && <span className="text-gray-400">, {p.route}</span>}
            <p className="mt-2 text-lg font-bold">{p.rate === null ? <span className="text-sm font-normal text-gray-400">Too short to compare</span> : <><Money c={p.rate} /> <span className="text-sm font-normal text-gray-400">an hour <SourceMark k="estimate" about="What the loot is worth at auction prices" /></span></>}</p>
            {p.real !== null && <p className="text-sm text-gray-300"><Money c={p.real} /> an hour really made <SourceMark k="recorded" about="Coin and sales your addon recorded" />{p.sold! < 0.995 ? <>, with {percent(p.sold!)} of the loot sold</> : ""}</p>}
            {p.unsold > 0 && <p className="text-sm text-gray-400">About <Money c={p.unsold} /> still unsold</p>}
            <p className="mt-2 text-xs text-gray-400">
              {p.counted > 0 && <>{trust(p.counted, 2, 5)} confidence: </>}{p.trips} {p.trips === 1 ? "trip" : "trips"}, {time(p.secs)} of farming
              {p.counted === 1 ? ". One more trip to rank it." : ""}
              {p.counted > 1 && p.low !== p.high ? <>. From <Money c={p.low!} /> to <Money c={p.high!} />.</> : ""}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const percent = (n: number) => `${Math.round(n * 100)}%`;
const ago = (secs: number) => (secs < 5400 ? `${Math.max(1, Math.round(secs / 60))} min` : secs < 172800 ? `${Math.round(secs / 3600)} hours` : `${Math.round(secs / 86400)} days`);
const nameOf = (p: PlaceRate) => (p.route ? `${p.place}, ${p.route}` : p.place);

// Two places side by side
function Compare({ list }: { list: PlaceRate[] }) {
  const [picked, setPicked] = useState<[number, number]>([0, 1]);
  const pair = picked.map((i) => list[i] ?? list[0]);
  const none = <span className="text-gray-500">Not known yet</span>;
  const rows: [string, (p: PlaceRate) => React.ReactNode][] = [
    ["Estimated an hour", (p) => (p.rate === null ? none : <Money c={p.rate} />)],
    ["Really made an hour", (p) => (p.real === null ? none : <Money c={p.real} />)],
    ["Loot sold so far", (p) => (p.sold === null ? none : percent(p.sold))],
    ["Still unsold", (p) => (p.real === null ? none : <Money c={p.unsold} />)],
    ["Time to sell at auction", (p) => (p.wait === null ? none : `about ${ago(p.wait)}`)],
    ["Trip to trip", (p) => steady(p) ?? <span className="text-gray-500">Needs 3 trips</span>],
    ["Trips", (p) => p.trips],
  ];
  return (
    <section className={`mt-6 ${box}`} aria-label="Compare two places">
      <h2 className="text-lg font-bold">Compare two places</h2>
      <table className="mt-3 w-full table-fixed text-sm">
        <thead>
          <tr>
            <th className="w-[34%]"><span className="sr-only">Measure</span></th>
            {[0, 1].map((n) => (
              <th key={n} className="p-1 text-left align-top font-normal">
                <select
                  aria-label={n ? "Second place" : "First place"}
                  className={`${field} w-full`}
                  value={picked[n]}
                  onChange={(e) => setPicked(n ? [picked[0], +e.target.value] : [+e.target.value, picked[1]])}
                >
                  {list.map((p, i) => <option key={i} value={i}>{nameOf(p)}</option>)}
                </select>
                <span className="mt-1 block text-xs text-gray-400 sm:hidden" aria-hidden>{nameOf(pair[n])}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, show]) => (
            <tr key={label} className="border-t border-neutral-800">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal text-gray-400">{label}</th>
              {pair.map((p, i) => <td key={i} className="px-2 py-1.5">{show(p)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-gray-400">A place with a lot still unsold can end up better than it looks here.</p>
    </section>
  );
}

function Sold({ v }: { v: FarmView }) {
  return (
    <section className={`mt-6 ${box}`} aria-label="What your loot sold for">
      <h2 className="text-lg font-bold">What your loot sold for</h2>
      <p className="mt-1 text-sm text-gray-400">Your most valuable loot since sales began being recorded. Auction prices are after the cut, with your deposit back.</p>
      <ul className="mt-2 text-sm">
        {v.sales.map((s) => {
          const other = s.farmed - s.sold - s.have;
          return (
            <li key={s.id} className="border-t border-neutral-800 py-2">
              <div className="flex items-center gap-2">
                <ItemIcon src={v.items[s.id]?.icon ?? null} size={20} />
                <Link href={`/auction/item/${s.id}`} className="min-w-0 truncate hover:underline" style={{ color: v.items[s.id]?.color }}>{v.items[s.id]?.name ?? `Item ${s.id}`}</Link>
                <span className="ml-auto shrink-0">{s.each === null ? <span className="text-gray-400">No auction sales yet</span> : <><Money c={s.each} /> each</>}</span>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-400">
                <span>Estimated <Money c={s.estimate} /> each</span>
                <span>{s.farmed} farmed</span>
                <span>{s.auctioned} sold at auction</span>
                {s.sold > s.auctioned && <span>{s.sold - s.auctioned} to vendors</span>}
                {s.have > 0 && <span>{s.have} still yours</span>}
                {other > 0 && <span>{other} used, in the mail or passed on</span>}
                {s.wait !== null && <span>Sells in about {ago(s.wait)}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-gray-400">The game doesn&apos;t say which trip a sold item came from, so sales count towards your oldest trip that looted it.</p>
    </section>
  );
}

function Line({ label, c }: { label: string; c: number | undefined | null }) {
  if (c == null) return null;
  return (
    <div className="flex justify-between gap-3 border-t border-neutral-800 py-1">
      <dt className="text-gray-400">{label}</dt>
      <dd><Money c={c} /></dd>
    </div>
  );
}

function TripCard({ t, v, busy, change }: { t: Trip; v: FarmView; busy: boolean; change: (c: FarmChange) => Promise<boolean> }) {
  const [route, setRoute] = useState(t.tag.route ?? "");
  const [goal, setGoal] = useState<string>(t.tag.goal ?? "");
  const [sure, setSure] = useState(false);
  const secs = farmSecs(t);
  const hand = inHand(t);
  const loot: [number, number, number | null][] = t.items ?? (t.top ?? []).map(([id, n]) => [id, n, null]);
  const best = t.items?.[0];
  return (
    <details className={box}>
      <summary className="cursor-pointer">
        <b>{t.zone ?? "Unknown"}{routeOf(t) ? `, ${routeOf(t)}` : ""}</b>
        <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-gray-400">
          <span>{when(t.t)}</span>
          <span>{t.who}</span>
          <span>{time(secs)}</span>
          <span className="text-gray-200"><Money c={t.v} /></span>
          {secs >= MIN_SECS && <span><Money c={perHour(t.v, secs)} /> an hour</span>}
          {t.tag.goal && <span>{t.tag.goal}</span>}
        </span>
      </summary>
      {best && t.v > 0 && best[2] >= t.v / 2 && (
        <p className="mt-3 text-sm text-amber-300">{v.items[best[0]]?.name ?? "One item"} was {Math.min(100, Math.round((100 * best[2]) / t.v))}% of this trip, so don&apos;t expect the same next time.</p>
      )}
      <div className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <dl>
          <Line label="Loot and coin, estimated" c={t.v} />
          <Line label="If you vendored it all" c={t.vend} />
          <div className="flex justify-between gap-3 border-t border-neutral-800 py-1"><dt className="text-gray-400">Farming time</dt><dd>{time(secs)}</dd></div>
          <div className="flex justify-between gap-3 border-t border-neutral-800 py-1"><dt className="text-gray-400">Whole trip</dt><dd>{time(t.secs)}</dd></div>
          <div className="flex justify-between gap-3 border-t border-neutral-800 py-1"><dt className="text-gray-400">Kills</dt><dd>{(t.kills ?? 0).toLocaleString("en-US")}</dd></div>
        </dl>
        {t.real && (
          <dl>
            <Line label="Coin looted" c={t.coin} />
            <Line label="Sold at auction" c={t.real.auctions} />
            <Line label="Sold to vendors" c={t.real.vendors} />
            {t.real.deposits > 0 && <Line label="Deposits" c={-t.real.deposits} />}
            <Line label="Spent at vendors" c={-(t.spent ?? 0)} />
            <Line label="Really made so far" c={t.real.made} />
            {secs >= MIN_SECS && <Line label="Really made an hour" c={perHour(t.real.made, secs)} />}
            <Line label="Still unsold, estimated" c={t.real.unsold} />
          </dl>
        )}
        {!t.real && hand !== null && (
          <dl>
            <Line label="Coin looted" c={t.coin} />
            <Line label="Sold to vendors" c={t.sold} />
            <Line label="Spent at vendors" c={-(t.spent ?? 0)} />
            <Line label="In hand" c={hand} />
            <Line label="In hand an hour" c={perHour(hand, t.secs)} />
          </dl>
        )}
      </div>
      {loot.length > 0 && (
        <ul className="mt-3 text-sm" aria-label="Best loot">
          {loot.map(([id, n, c]) => (
            <li key={id} className="flex items-center gap-2 border-t border-neutral-800 py-1">
              <ItemIcon src={v.items[id]?.icon ?? null} size={20} />
              <Link href={`/auction/item/${id}`} className="min-w-0 truncate hover:underline" style={{ color: v.items[id]?.color }}>{v.items[id]?.name ?? `Item ${id}`}</Link>
              <span className="text-gray-400">x{n}</span>
              {c !== null && <span className="ml-auto"><Money c={c} /></span>}
            </li>
          ))}
        </ul>
      )}
      {(t.mobs?.length ?? 0) > 0 && <p className="mt-3 text-sm text-gray-400">Mostly {t.mobs!.map(([name, k]) => `${name} (${k})`).join(", ")}.</p>}
      <form
        className="mt-3 flex flex-wrap items-end gap-2 border-t border-neutral-800 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void change({ do: "tag", key: t.key, route, goal });
        }}
      >
        <label className="text-xs text-gray-400">Route or spot
          <input className={`${field} mt-1 block w-44 text-gray-100`} value={route} maxLength={MAX_ROUTE} placeholder={t.name ?? ""} onChange={(e) => setRoute(e.target.value)} />
        </label>
        <label className="text-xs text-gray-400">Farming for
          <select className={`${field} mt-1 block text-gray-100`} value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">Not set</option>
            {FARM_GOALS.map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
        <button type="submit" className="tab-btn" disabled={busy || (route.trim() === (t.tag.route ?? "") && goal === (t.tag.goal ?? ""))}>Save</button>
        {sure ? (
          <button type="button" className="tab-btn ml-auto" disabled={busy} onClick={() => change({ do: "remove", key: t.key })}>Really remove</button>
        ) : (
          <button type="button" className="ml-auto py-1.5 text-xs text-gray-400 hover:text-red-300" onClick={() => setSure(true)}>Remove from site</button>
        )}
      </form>
    </details>
  );
}

function Friends({ v, busy, change }: { v: FarmView; busy: boolean; change: (c: FarmChange) => Promise<boolean> }) {
  return (
    <section className={`mt-6 ${box}`}>
      <h2 className="text-lg font-bold">Friends&apos; places</h2>
      {v.friends.length ? (
        <ul className="mt-2 text-sm">
          {v.friends.map((f) => (
            <li key={`${f.player}|${f.place}|${f.route}`} className="flex flex-wrap gap-x-3 border-t border-neutral-800 py-1.5">
              <b>{f.player}</b>
              <span>{f.place}{f.route ? `, ${f.route}` : ""}</span>
              <span className="ml-auto"><Money c={f.rate} /> an hour ({f.trips} {f.trips === 1 ? "trip" : "trips"})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-gray-400">Nobody is sharing yet.</p>
      )}
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={v.share} disabled={busy} onChange={(e) => change({ do: "share", on: e.target.checked })} />
        <span>Show friends how my places pay. They see the place, gold an hour and number of trips, never your loot or how much gold you have.</span>
      </label>
    </section>
  );
}
