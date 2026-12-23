"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { evenRuns, type Tier, type Unscored, type Upgrade, type UpgradeView, type Way } from "../../../lib/upgradeMath";
import { ItemIcon, Money, ago, itemHref } from "../../auction/ui";

const TIER: Record<Tier, [string, string]> = {
  S: ["bg-amber-400 text-black", "Big gain and easy to get"],
  A: ["bg-emerald-500/80 text-black", "Good gain for the effort"],
  B: ["bg-sky-500/70 text-black", "Worth it when you get the chance"],
  C: ["bg-neutral-600 text-white", "Small gain or a long haul"],
};
const FIRST = 6;
const mins = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`; };
const names = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const copperOf = (w: Way) => (w.how === "gold" ? w.copper : null);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

// Which upgrade to go for next (/api/upgrades, lib/upgrades.ts)
export default function UpgradesCard({ characterId, characterName }: { characterId: string; characterName: string }) {
  const [view, setView] = useState<UpgradeView | null>(null);
  const [failed, setFailed] = useState(false);
  const [budget, setBudget] = useState("50");
  const [asked, setAsked] = useState<number | null>(null); // gold
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/upgrades?character=${characterId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: UpgradeView) => live && setView(v))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [characterId]);

  const shell = (body: React.ReactNode) => <section id="upgrades" className="rounded bg-neutral-800 p-4"><h2 className="font-bold">What to upgrade next</h2>{body}</section>;
  if (!view) return shell(<p className="mt-2 text-sm text-gray-400">{failed ? "Couldn't rank upgrades right now." : "Weighing up upgrades..."}</p>);
  if (!view.supported) return shell(<p className="mt-2 text-sm text-gray-400">{view.why}</p>);

  const amount = Number(budget);
  const valid = Number.isFinite(amount) && amount > 0;
  const fits = asked === null ? [] : view.upgrades.filter((u) => (copperOf(u.way) ?? Infinity) <= asked * 10000).sort((a, b) => b.gain - a.gain || copperOf(a.way)! - copperOf(b.way)!);
  const popular = asked === null ? [] : view.unscored.filter((u) => u.uses && u.uses.n >= u.uses.of / 2 && (copperOf(u.way) ?? Infinity) <= asked * 10000);
  const shown = all ? view.upgrades : view.upgrades.slice(0, FIRST);

  return shell(
    <>
      <p className="mt-1 text-xs text-gray-400">
        {characterName}&apos;s missing gear and enchants, by estimated extra damage on a raid boss against what they take to get.
        {view.from === "set" && <> No Pre-BiS list yet, so this uses the {view.setName} set.</>}
      </p>

      <form className="mt-3 flex flex-wrap items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); if (valid) setAsked(amount); }}>
        <button type="submit" disabled={!valid} className="rounded bg-amber-500 px-3 py-1.5 font-semibold text-black hover:bg-amber-400 disabled:opacity-50">Best upgrade under</button>
        <label className="flex items-center gap-1.5 text-gray-300">
          <input type="number" min={1} step={1} inputMode="numeric" aria-label="Budget in gold" value={budget} onChange={(e) => { setBudget(e.target.value); setAsked(null); }} className="w-20 rounded border border-neutral-600 bg-neutral-900 px-2 py-1.5 text-white" />
          gold
        </label>
        <span className="flex items-center gap-1 text-xs text-gray-400">{characterName} has <Money c={view.gold} /></span>
      </form>
      {asked !== null && (
        <div role="status" className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {fits[0] ? (
            <>
              <p className="flex flex-wrap items-center gap-x-2"><Name u={fits[0]} /><b className="text-emerald-300">about {signed(fits[0].gain)} damage</b></p>
              <p className="mt-0.5 text-gray-300"><How w={fits[0].way} /></p>
              {fits[0].until && <p className="mt-0.5 text-xs text-amber-200"><Until u={fits[0]} /></p>}
              {fits.length > 1 && <p className="mt-1.5 text-xs text-gray-400">Next best: {fits.slice(1, 3).map((u) => `${u.name} (${signed(u.gain)})`).join(", ")}</p>}
            </>
          ) : <p className="text-gray-300">Nothing on this list that gold can buy costs {asked}g or less.</p>}
          {popular.length > 0 && <p className="mt-1.5 text-xs text-gray-300">The estimate can&apos;t judge these, but most top raiders use them: {popular.map((u) => `${u.name} (${u.slot}, ${Math.round(copperOf(u.way)! / 10000)}g)`).join(", ")}</p>}
        </div>
      )}

      {view.upgrades.length ? <ul className="mt-3">{shown.map((u) => <Row key={u.key} u={u} gold={view.gold} />)}</ul> : <p className="mt-3 text-sm text-gray-300">Nothing left here adds damage by this estimate.</p>}
      {view.upgrades.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="mt-1 text-sm text-amber-300 hover:underline">{all ? "Show fewer" : `Show all ${view.upgrades.length}`}</button>}

      {view.unscored.length > 0 && (
        <details className="mt-3 rounded border border-neutral-700 bg-neutral-900/50 p-3 text-sm">
          <summary className="cursor-pointer text-gray-300">{view.unscored.length} more with no gain the estimate can see</summary>
          <ul className="mt-2 space-y-2">{view.unscored.map((u) => <Other key={u.key} u={u} />)}</ul>
        </details>
      )}

      <details className="mt-3 text-xs text-gray-400">
        <summary className="cursor-pointer hover:text-gray-200">How this is worked out</summary>
        <div className="mt-2 space-y-1.5">
          <p>The gain is a rough estimate from the game&apos;s own rules: weapon damage, attack power, crit and the chance to hit a boss three levels above you, starting from {characterName}&apos;s synced stats. It isn&apos;t a simulation.</p>
          <p>It leaves out procs, Use effects, haste on items, spell damage, mana, survival and talents that boost a stat. Those are listed on each item, so an upgrade can be worth more than it says.</p>
          {view.hit && <p>Hit: {view.hit.now}% now from gear, talents and race. {view.hit.need}% stops abilities missing a raid boss; past that, more hit only helps swings with two weapons.</p>}
          <p>Priority puts the gain (1.2% or more is big, under 0.6% is small) against the effort: gold compared with what {characterName} has, or how many runs a drop needs. A stand-in, or an enchant on something the list will replace, drops one letter.</p>
          <p>Each gain is for that one change on its own, so they don&apos;t add up exactly.{view.snapT ? ` Prices from ${ago(view.snapT)}.` : ""}</p>
        </div>
      </details>
    </>
  );
}

function Name({ u }: { u: Upgrade | Unscored }) {
  const body = <>{u.icon && <ItemIcon src={u.icon} size={20} />}<span className="min-w-0 break-words">{u.name}</span></>;
  return u.id ? <Link href={itemHref(u.id)} className="inline-flex min-w-0 items-center gap-1.5 font-semibold hover:underline" style={{ color: u.color }}>{body}</Link> : <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold" style={{ color: u.color }}>{body}</span>;
}

function Until({ u }: { u: Upgrade | Unscored }) {
  return u.kind === "enchant" ? <>The list replaces this item with {u.until}, so the enchant won&apos;t last</> : u.listGain !== null && u.gain > u.listGain ? <>Not on the list, but scores higher than its pick, {u.until} ({signed(u.listGain)})</> : <>A stand-in until {u.until}</>;
}

function How({ w }: { w: Way }) {
  if (w.how === "gold")
    return <span className="inline-flex flex-wrap items-center gap-x-1"><Money c={w.copper} /> {w.via === "auction" ? "at the auction house" : w.via === "vendor" ? `from ${w.who}` : <>in materials{w.who ? `, made by ${w.who}` : ", plus an enchanter"}</>}</span>;
  if (w.how === "tokens") return <>{w.n} {w.token} from {w.from}</>;
  if (w.how === "reward") return <>{w.from}</>;
  if (w.how === "unknown") return <>{w.text}</>;
  const n = w.chance ? evenRuns(w.chance) : null;
  return (
    <>
      {w.quest ? <>Quest: {w.quest}</> : w.boss}, <Link href={w.guide} className="text-amber-200 hover:underline">{w.place}</Link>
      {w.chance ? ` · ${Math.round(w.chance * 10) / 10}% drop${w.forever ? "" : " (Classic)"}` : ""}
      {n && <> · even odds after {n} {n === 1 ? "run" : "runs"}{w.median && !w.raid ? `, about ${mins(w.median * n)}` : ""}</>}
    </>
  );
}

function Row({ u, gold }: { u: Upgrade; gold: number }) {
  const [open, setOpen] = useState(false);
  const [look, why] = TIER[u.tier];
  const w = u.way;
  return (
    <li className="border-t border-neutral-700/70 py-2.5 text-sm">
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-start gap-x-3">
        <span title={why} className={`grid h-7 w-7 place-items-center rounded font-bold ${look}`}><span className="sr-only">Priority </span>{u.tier}</span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2"><Name u={u} /><span className="text-xs text-gray-400">{u.slot}{u.kind === "enchant" ? " enchant" : ""}</span></p>
          <p className="mt-0.5 text-xs text-gray-300"><How w={w} /></p>
          {w.how === "gold" && w.copper > gold && <p className="flex items-center gap-1 text-xs text-gray-400"><Money c={w.copper - gold} /> short</p>}
          {w.how === "run" && w.friends.length > 0 && <p className="text-xs text-emerald-300">{names(w.friends)} {w.friends.length === 1 ? "needs" : "need"} something there too</p>}
          {u.until && <p className="text-xs text-amber-200"><Until u={u} /></p>}
          {u.setsLost.length > 0 && <p className="text-xs text-red-300">Breaks {u.setsLost.join("; ")}</p>}
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-right">
          <span className="block font-bold tabular-nums text-emerald-300">{signed(u.gain)}</span>
          <span className="text-xs text-gray-400 underline decoration-dotted">{open ? "Hide" : "Why"}</span>
        </button>
      </div>
      {open && (
        <div className="ml-10 mt-2 space-y-1 rounded bg-neutral-900/70 p-2 text-xs text-gray-300">
          <p className="text-gray-400">{u.kind === "enchant" ? (u.instead ? `Instead of ${u.instead}` : "Nothing on it now") : u.instead ? `Instead of ${u.instead}` : "That slot is empty"}</p>
          <p>{u.changes.join(", ")}</p>
          {u.setsGained.length > 0 && <p className="text-emerald-300">Completes {u.setsGained.join("; ")}</p>}
          {u.uses && <p>{u.uses.n} of {u.uses.of} top raiders use it</p>}
          {w.how === "run" && w.kills !== null && w.kills > 0 && <p>{w.kills} logged {w.kills === 1 ? "kill" : "kills"} of {w.boss} so far</p>}
          {u.notCounted.length > 0 && <p className="text-gray-400">Not in the estimate: {u.notCounted.join(" ")}</p>}
        </div>
      )}
    </li>
  );
}

function Other({ u }: { u: Unscored }) {
  return (
    <li className="text-xs text-gray-300">
      <p className="flex flex-wrap items-center gap-x-2 text-sm"><Name u={u} /><span className="text-xs text-gray-400">{u.slot}{u.kind === "enchant" ? " enchant" : ""}{u.instead ? `, instead of ${u.instead}` : ""}</span></p>
      <p><How w={u.way} /></p>
      {u.uses && <p>{u.uses.n} of {u.uses.of} top raiders use it</p>}
      {u.changes.length > 0 && <p className="text-gray-400">{u.changes.join(", ")}</p>}
      <p className="text-amber-200">{u.gain < 0 ? `${signed(u.gain)} on the stats that are counted` : "No change on the stats that are counted"}</p>
      {u.setsGained.length > 0 && <p className="text-emerald-300">Completes {u.setsGained.join("; ")}</p>}
      {u.setsLost.length > 0 && <p className="text-red-300">Breaks {u.setsLost.join("; ")}</p>}
      {u.notCounted.length > 0 && <p className="text-gray-400">Not counted: {u.notCounted.join(" ")}</p>}
    </li>
  );
}
