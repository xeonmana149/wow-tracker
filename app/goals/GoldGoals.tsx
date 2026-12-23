"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { MAX_COPPER, MAX_GOALS, type GoldGoal, type GoldSettings } from "../../lib/goldGoals";
import type { GoldView, ItemPrice, Way } from "../../lib/goldWallet";
import { ago, ItemIcon, Money } from "../auction/ui";
import { loadGold, saveGold } from "./api";

export type Pick = { id: number; name: string; color: string; icon: string | null };

const box = "rounded-lg border border-neutral-700 bg-neutral-900/80 p-4";
const field = "rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm";
const asGold = (c: number) => (c ? String(c / 10000) : "");
// What was typed as copper, or null when it isn't an amount
const asCopper = (s: string) => {
  const n = Math.round(Number(s || 0) * 10000);
  return Number.isFinite(n) && n >= 0 && n <= MAX_COPPER ? n : null;
};

export default function GoldGoals({ pick }: { pick: Pick | null }) {
  const [view, setView] = useState<GoldView | null>(null);
  const [problem, setProblem] = useState<{ signedOut: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    loadGold().then((a) => {
      if (!alive) return;
      if (a.ok) setView(a.data);
      else setProblem(a);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function save(next: GoldSettings): Promise<boolean> {
    setBusy(true);
    const a = await saveGold(next);
    setBusy(false);
    if (a.ok) setView(a.data);
    setProblem(a.ok ? null : a);
    return a.ok;
  }

  if (problem?.signedOut)
    return (
      <p className={`mt-4 ${box} text-gray-300`}>
        <Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to set gold goals. Only you can see them.
      </p>
    );
  return (
    <>
      {problem && <p role="alert" className="mt-4 rounded border border-red-500/50 bg-red-950/40 p-3 text-red-200">{problem.error}</p>}
      {view ? <GoalsView v={view} pick={pick} busy={busy} save={save} /> : !problem && <p className="mt-4 text-gray-400">Loading your gold...</p>}
    </>
  );
}

function Tile({ label, children, note, strong }: { label: string; children: ReactNode; note?: ReactNode; strong?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${strong ? "border-amber-700/60 bg-amber-950/20" : "border-neutral-700 bg-neutral-900/60"}`}>
      <div className="text-xs text-gray-400">{label}</div>
      <div className="mt-1 text-xl font-bold">{children}</div>
      {note && <div className="mt-1 text-xs text-gray-400">{note}</div>}
    </div>
  );
}

export function GoalsView({ v, pick, busy, save }: { v: GoldView; pick: Pick | null; busy: boolean; save: (s: GoldSettings) => Promise<boolean> }) {
  const { settings: s, wallet: w } = v;
  const live = s.goals.filter((g) => !g.done);
  const done = s.goals.filter((g) => g.done);
  const change = (id: string, to: Partial<GoldGoal>) => save({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...to } : g)) });
  const remove = (id: string) => save({ ...s, goals: s.goals.filter((g) => g.id !== id) });
  return (
    <>
      <section className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Your gold">
        <Tile label="Free to spend" strong><Money c={w.free} /></Tile>
        <Tile label="All your characters"><Money c={w.total} /></Tile>
        <Tile label="Set aside for goals"><Money c={w.aside} /></Tile>
        <Tile label="Always keep"><Floor key={s.floor} floor={s.floor} busy={busy} save={(floor) => save({ ...s, floor })} /></Tile>
      </section>
      {w.over > 0 && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-amber-300">
          You&apos;ve set aside <Money c={w.over} /> more than you have. Lower a goal, or what you always keep.
        </p>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-gray-400">
        {v.pace ? <>Over the last {v.pace.days} days your gold went {v.pace.perDay >= 0 ? "up" : "down"} by about <Money c={Math.abs(v.pace.perDay)} /> a day.</> : "Your daily gold shows here once Forever Gold has sent a few days of it."}
        {v.farm && <span className="inline-flex flex-wrap items-center gap-1.5">Your farming trips make about <Money c={v.farm.perHour} /> an hour ({v.farm.trips} {v.farm.trips === 1 ? "trip" : "trips"}, loot at auction prices).</span>}
      </p>
      <details className="mt-2 text-sm text-gray-400">
        <summary className="cursor-pointer">Where your gold is</summary>
        <ul className="mt-2 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-4">
          {v.chars.map((c) => (
            <li key={c.name} className="flex flex-wrap items-center gap-x-2 border-t border-neutral-800 py-1">
              <span className="text-gray-200">{c.name}</span>
              <span className="ml-auto"><Money c={c.money} /></span>
              {c.since && <span className="w-full text-xs text-amber-300">not updated since {ago(c.since)}</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs">Each balance is from that character&apos;s last sync. Gold in the mail and unsold auctions isn&apos;t counted.</p>
      </details>

      <AddGoal key={`${pick?.id ?? 0}-${s.rev}`} pick={pick} full={s.goals.length >= MAX_GOALS} busy={busy} add={(g) => save({ ...s, goals: [...s.goals, g] })} />

      <h2 className="mt-6 text-xl font-bold">Your goals</h2>
      {live.length ? (
        <div className="mt-2 grid items-start gap-4 lg:grid-cols-2">
          {live.map((g) => <Card key={`${g.id}-${g.aside}-${g.target}`} g={g} v={v} busy={busy} change={(to) => change(g.id, to)} remove={() => remove(g.id)} />)}
        </div>
      ) : (
        <p className={`mt-2 ${box} text-gray-400`}>No goals yet. Add one above, or just choose an amount to always keep.</p>
      )}
      {done.length > 0 && (
        <details className={`mt-6 ${box}`}>
          <summary className="cursor-pointer font-bold">Finished ({done.length})</summary>
          <ul className="mt-2 text-sm">
            {done.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 border-t border-neutral-800 py-2">
                <span className="text-gray-200">{g.name}</span>
                <span className="text-xs text-gray-500">{ago(g.done!)}</span>
                <button type="button" disabled={busy} className="ml-auto text-xs text-gray-400 hover:text-gray-200" onClick={() => change(g.id, { done: null })}>Put it back</button>
                <button type="button" disabled={busy} className="text-xs text-gray-400 hover:text-red-300" onClick={() => remove(g.id)}>Remove</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Floor({ floor, busy, save }: { floor: number; busy: boolean; save: (c: number) => void }) {
  const [text, setText] = useState(asGold(floor));
  const c = asCopper(text);
  return (
    <form className="flex items-center gap-2 text-sm font-normal" onSubmit={(e) => { e.preventDefault(); if (c !== null) save(c); }}>
      <input type="number" min={0} step="0.01" value={text} onChange={(e) => setText(e.target.value)} placeholder="0" aria-label="Gold to always keep" className={`${field} w-24`} />
      gold
      {c !== null && c !== floor && <button type="submit" disabled={busy} className="tab-btn tab-btn-active disabled:opacity-50">Save</button>}
    </form>
  );
}

const wayText = (w: Way) => (w.how === "auction" ? "cheapest at auction" : w.how === "craft" ? `materials, crafted by ${w.who}` : `sold by ${w.who}`);

function Card({ g, v, busy, change, remove }: { g: GoldGoal; v: GoldView; busy: boolean; change: (to: Partial<GoldGoal>) => void; remove: () => void }) {
  const [aside, setAside] = useState(asGold(g.aside));
  const [target, setTarget] = useState(asGold(g.target));
  const it: ItemPrice | undefined = g.item ? v.items[g.item] : undefined;
  const way = it?.ways[0] ?? null;
  const cost = g.target || way?.cost || 0;
  const { free, total } = v.wallet;
  const have = g.kind === "total" ? total : g.aside;
  const missing = Math.max(0, cost - have);
  // For something to buy, gold that isn't promised to anything counts too
  const short = g.kind === "total" ? missing : Math.max(0, missing - free);
  const perDay = v.pace?.perDay ?? 0;
  const days = short && perDay > 0 ? Math.ceil(short / perDay) : null;
  const hours = short && v.farm && v.farm.perHour > 0 ? short / v.farm.perHour : null;
  const pct = cost ? Math.min(100, Math.floor((have / cost) * 100)) : 0;
  const put = asCopper(aside);
  const want = asCopper(target);
  const suggest = Math.min(missing, free);
  return (
    <article className={box}>
      <div className="flex flex-wrap items-center gap-3">
        {it && <ItemIcon src={it.icon} size={32} />}
        <h3 className="min-w-0 text-lg font-bold" style={{ color: it?.color }}>
          {it ? <Link href={`/auction/item/${it.id}`} className="hover:underline">{it.name}</Link> : g.name}
        </h3>
        <span className="ml-auto font-semibold">{cost ? <Money c={cost} /> : <span className="text-sm text-gray-400">No price right now</span>}</span>
      </div>
      {it && (
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-400">
          {g.target ? "The price you set." : null}
          {it.ways.length ? it.ways.map((w, i) => <span key={w.how} className="inline-flex items-center gap-1">{i || g.target ? <>· <Money c={w.cost} /></> : null} {wayText(w)}</span>) : "Nobody is selling it, and nobody here can craft it. Set the price you expect to pay below."}
        </p>
      )}
      {cost > 0 && (
        <>
          <div className="mt-3 h-2 overflow-hidden rounded bg-neutral-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name}: ${pct}%`}>
            <div className="h-full bg-amber-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
            {!missing ? (
              <span className="font-semibold text-emerald-300">{g.kind === "total" ? "You've reached it." : "Fully set aside. You can buy it."}</span>
            ) : !short ? (
              <span className="text-emerald-300">You have enough free gold for this.</span>
            ) : (
              <>
                <Money c={short} /> to go{g.kind === "total" ? "" : ", counting your free gold"}.
                {days !== null && <span className="text-gray-400">About {days === 1 ? "a day" : `${days.toLocaleString("en-US")} days`} at your recent pace{hours !== null ? `, or ${hours < 1 ? "under an hour" : `${Math.ceil(hours)} h`} of farming` : ""}.</span>}
                {days === null && hours !== null && <span className="text-gray-400">About {hours < 1 ? "an hour" : `${Math.ceil(hours)} h`} of farming.</span>}
              </>
            )}
          </p>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
        {g.kind !== "total" && (
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (put !== null) change({ aside: put }); }}>
            <label className="flex flex-col gap-1 text-xs text-gray-400">Set aside (gold)
              <input type="number" min={0} step="0.01" value={aside} onChange={(e) => setAside(e.target.value)} placeholder="0" className={`${field} w-28 text-gray-100`} />
            </label>
            {put !== null && put !== g.aside && <button type="submit" disabled={busy} className="tab-btn tab-btn-active disabled:opacity-50">Save</button>}
          </form>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (want !== null && (want || g.kind === "item")) change({ target: want }); }}>
          <label className="flex flex-col gap-1 text-xs text-gray-400">{g.kind === "item" ? "Your own price (optional)" : g.kind === "total" ? "Total to reach (gold)" : "Price (gold)"}
            <input type="number" min={0} step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={g.kind === "item" ? "today's price" : ""} className={`${field} w-32 text-gray-100`} />
          </label>
          {want !== null && want !== g.target && (want > 0 || g.kind === "item") && <button type="submit" disabled={busy} className="tab-btn tab-btn-active disabled:opacity-50">Save</button>}
        </form>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {g.kind !== "total" && suggest > 0 && (
          <button type="button" disabled={busy} className="tab-btn inline-flex items-center gap-1.5 disabled:opacity-50" onClick={() => change({ aside: g.aside + suggest })}>
            Set aside <Money c={suggest} /> more
          </button>
        )}
        <button type="button" disabled={busy} className="tab-btn disabled:opacity-50" onClick={() => change({ done: Math.floor(Date.now() / 1000), aside: 0 })}>
          {g.kind === "total" ? "Done" : "Bought it"}
        </button>
        <button type="button" disabled={busy} className="ml-auto text-xs text-gray-400 hover:text-red-300" onClick={remove}>Remove</button>
      </div>
    </article>
  );
}

const IDEAS = ["Epic mount", "Raid consumables", "Profession levelling"];

function AddGoal({ pick, full, busy, add }: { pick: Pick | null; full: boolean; busy: boolean; add: (g: GoldGoal) => void }) {
  const [kind, setKind] = useState<"buy" | "total">("buy");
  const [name, setName] = useState("");
  const [gold, setGold] = useState("");
  const c = asCopper(gold);
  const id = () => crypto.randomUUID();
  if (full) return <p className="mt-6 text-sm text-gray-400">You have {MAX_GOALS} goals, which is the most there can be. Remove one to add another.</p>;
  return (
    <section className={`mt-6 ${box}`}>
      <h2 className="text-lg font-bold">Add a goal</h2>
      {pick && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ItemIcon src={pick.icon} size={28} />
          <span className="font-semibold" style={{ color: pick.color }}>{pick.name}</span>
          <button type="button" disabled={busy} className="tab-btn tab-btn-active disabled:opacity-50" onClick={() => add({ id: id(), kind: "item", name: pick.name, item: pick.id, target: 0, aside: 0, done: null })}>
            Save up for it
          </button>
        </div>
      )}
      <form action="/goals" className="mt-3 flex flex-wrap gap-2">
        <input name="q" aria-label="Search items to save up for" placeholder="Find an item, like Lionheart Helm" className={`${field} min-w-0 flex-1 sm:max-w-md`} />
        <button type="submit" className="tab-btn">Search</button>
      </form>
      <form
        className="mt-4 flex flex-wrap items-end gap-3 border-t border-neutral-800 pt-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (c) add({ id: id(), kind, name: kind === "total" ? `Reach ${(c / 10000).toLocaleString("en-US")} gold` : name.trim(), item: null, target: c, aside: 0, done: null });
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-gray-400">Or something else
          <select value={kind} onChange={(e) => setKind(e.target.value as "buy" | "total")} className={`${field} text-gray-100`}>
            <option value="buy">Something to buy</option>
            <option value="total">A total to reach</option>
          </select>
        </label>
        {kind === "buy" && (
          <label className="flex flex-col gap-1 text-xs text-gray-400">What for
            <input required maxLength={80} list="gold-goal-ideas" value={name} onChange={(e) => setName(e.target.value)} className={`${field} w-52 text-gray-100`} />
            <datalist id="gold-goal-ideas">{IDEAS.map((i) => <option key={i} value={i} />)}</datalist>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs text-gray-400">{kind === "buy" ? "What it costs (gold)" : "How much (gold)"}
          <input type="number" required min={0.01} step="0.01" value={gold} onChange={(e) => setGold(e.target.value)} className={`${field} w-32 text-gray-100`} />
        </label>
        <button type="submit" disabled={busy || !c || (kind === "buy" && !name.trim())} className="tab-btn tab-btn-active disabled:opacity-50">Add goal</button>
      </form>
    </section>
  );
}
