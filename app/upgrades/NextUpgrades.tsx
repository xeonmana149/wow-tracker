"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EFFORT, evenRuns, SOURCES, type Alt, type EnchantPick, type ListKind, type Pick, type SlotRow, type UpgradeView, type Way } from "../../lib/upgradeMath";
import { GEAR_SLOTS } from "../../lib/bisSlots";
import type { Wallet } from "../../lib/goldGoals";
import { priceText } from "../../lib/currencies";
import CurrencyCost from "../CurrencyCost";
import { supabase } from "../../lib/supabase";
import { ago, itemHref, ItemIcon, Money } from "../auction/ui";
import { loadGoldLight } from "../goals/api";
import SourceMark, { Chance, MarkKey } from "../SourceMark";

// What to get next, one target per slot (/api/upgrades, lib/upgrades.ts).
// The character page shows every slot; the compact view shows three at a time.
const SORTS = [
  ["easy", "Easiest first"],
  ["hard", "Hardest first"],
  ["cheap", "Cheapest first"],
  ["dear", "Most expensive"],
  ["gain", "Biggest gain"],
  ["slot", "Gear slot order"],
] as const;
type Sort = (typeof SORTS)[number][0];
type Settings = { list: ListKind; sort: Sort; slot: string; source: string; max: string; solo: boolean; enchants: boolean; done: boolean };
const START: Settings = { list: "prebis", sort: "easy", slot: "", source: "", max: "", solo: false, enchants: false, done: false };
const PAGE = 3;

// Kept per character and spec. The spec comes with the first answer, so the
// character's last used one is remembered to know which to start with.
const KEY = "wft-upgrades";
function readAll(): Record<string, Partial<Settings>> {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
}
function readFor(who: string, spec?: string | null): Settings {
  const all = readAll();
  const s = { ...START, ...((spec && all[`${who}|${spec}`]) || all[who]) };
  return { ...s, list: s.list === "bis" ? "bis" : "prebis", sort: SORTS.some(([k]) => k === s.sort) ? s.sort : "easy", max: String(s.max ?? "") };
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}%`;
const mins = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`; };
const names = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const SOLO = new Set(["Auction house", "Crafting", "Vendor", "Reputation"]);

function arrange(rows: SlotRow[], s: Settings): SlotRow[] {
  const max = s.max.trim() === "" ? null : Number(s.max) * 10000;
  const costOf = (r: SlotRow) => (s.enchants ? (r.enchant?.cost ?? null) : r.target.cost);
  const gainOf = (r: SlotRow) => (s.enchants ? (r.enchant?.gain ?? null) : r.target.gain);
  const shown = rows.filter((r) =>
    (s.enchants ? r.enchant !== null : s.done || !r.done) &&
    (!s.slot || r.slot === s.slot) &&
    (s.enchants || !s.source || r.target.sources.some((x) => x === s.source)) &&
    (s.enchants || !s.solo || r.done || r.target.sources.some((x) => SOLO.has(x))) &&
    (max === null || !Number.isFinite(max) || (costOf(r) !== null && costOf(r)! <= max))
  );
  const val = (r: SlotRow): number | null =>
    s.sort === "slot" ? 0 : s.sort === "gain" ? gainOf(r) : s.sort === "cheap" || s.sort === "dear" || s.enchants ? costOf(r) : r.target.effort === null ? null : r.target.effort * 1e6 + r.target.order;
  const down = s.sort === "hard" || s.sort === "dear" || s.sort === "gain" ? -1 : 1;
  const at = (r: SlotRow) => (GEAR_SLOTS as readonly string[]).indexOf(r.slot);
  return shown.sort((a, b) => {
    if (s.sort === "slot") return at(a) - at(b);
    if (!s.enchants && a.done !== b.done) return a.done ? 1 : -1;
    const [x, y] = [val(a), val(b)];
    // What isn't known goes last, whichever way it's sorted
    if ((x === null) !== (y === null)) return x === null ? 1 : -1;
    return down * ((x ?? 0) - (y ?? 0)) || (gainOf(b) ?? -100) - (gainOf(a) ?? -100) || at(a) - at(b);
  });
}

export default function NextUpgrades({ characterId, characterName, ownerId, compact = false, round = 0 }: { characterId: string; characterName: string; ownerId?: string | null; compact?: boolean; round?: number }) {
  const [views, setViews] = useState<Partial<Record<ListKind, UpgradeView>>>({});
  const [failed, setFailed] = useState(false);
  const [set, setSet] = useState<Settings | null>(null);
  const [filters, setFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [wallet, setWallet] = useState<Wallet | null>(null);

  const list = set?.list ?? "prebis";
  useEffect(() => {
    let live = true;
    // Read after mounting: the server can't know what this browser saved
    const saved = set ?? readFor(characterId);
    fetch(`/api/upgrades?character=${characterId}&list=${saved.list}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: UpgradeView) => {
        if (!live) return;
        setSet((s) => s ?? { ...readFor(characterId, v.spec), list: saved.list });
        setViews((x) => ({ ...x, [saved.list]: v }));
        setFailed(false);
      })
      .catch(() => {
        if (!live) return;
        setSet((s) => s ?? saved);
        setFailed(true);
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the list matters here
  }, [characterId, list, round]);

  // The owner's gold goals, so a purchase that eats into them can say so
  useEffect(() => {
    if (!ownerId) return;
    let live = true;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user.id === ownerId) loadGoldLight().then((a) => live && a.ok && setWallet(a.data.wallet));
    });
    return () => { live = false; };
  }, [ownerId]);

  const change = (x: Partial<Settings>) => {
    const next = { ...(set ?? START), ...x };
    setSet(next);
    setPage(0);
    if (x.list) setFailed(false);
    try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [characterId]: next, ...(views[list]?.spec ? { [`${characterId}|${views[list].spec}`]: next } : {}) })); } catch { /* private window */ }
  };

  const view = views[list];
  const s = set ?? START;
  const rows = view ? arrange([...view.rows], s) : [];
  const start = compact ? Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1)) * PAGE : 0;
  const shown = compact ? rows.slice(start, start + PAGE) : rows;
  const missing = view?.rows.filter((r) => !r.done).length ?? 0;
  const enchants = view?.rows.filter((r) => r.enchant).length ?? 0;
  const filtered = !!(s.source || s.max || s.solo || s.enchants || s.done);
  const clear = () => change({ slot: "", source: "", max: "", solo: false, enchants: false, done: false });
  const field = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-gray-100";

  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!compact && <h2 className="text-lg font-bold">Next upgrades</h2>}
        <div role="group" aria-label="Target list" className="flex rounded bg-neutral-950/70 p-0.5 text-sm">
          {(["prebis", "bis"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={list === k} onClick={() => change({ list: k })} className={`rounded px-3 py-1 font-semibold ${list === k ? "bg-amber-500/25 text-amber-200" : "text-gray-300 hover:text-white"}`}>{k === "bis" ? "BiS" : "Pre-BiS"}</button>
          ))}
        </div>
        {compact && <Link href={`/character/${characterId}#goals`} className="text-xs text-amber-300 hover:underline">View all</Link>}
      </div>
      <div className="mt-2 flex gap-1.5">
        <select aria-label="Gear slot" value={s.slot} onChange={(e) => change({ slot: e.target.value })} className={`${field} flex-1`}>
          <option value="">All slots</option>
          {GEAR_SLOTS.map((x) => <option key={x}>{x}</option>)}
        </select>
        <select aria-label="Sort" value={s.sort} onChange={(e) => change({ sort: e.target.value as Sort })} className={`${field} flex-[1.3]`}>
          {SORTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <button type="button" aria-expanded={filters} onClick={() => setFilters(!filters)} className={`${field} shrink-0 font-semibold text-amber-200`}>Filters{filtered && <><span aria-hidden="true"> •</span><span className="sr-only"> on</span></>}</button>
      </div>
      {filters && (
        <div className="mt-2 space-y-2 rounded border border-neutral-700 bg-neutral-950/50 p-2.5 text-sm text-gray-200">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <select aria-label="Where it comes from" value={s.source} disabled={s.enchants} onChange={(e) => change({ source: e.target.value })} className={field}>
              <option value="">All sources</option>
              {SOURCES.map((x) => <option key={x}>{x}</option>)}
            </select>
            <label className="flex items-center gap-1.5">Max gold <input type="number" min={0} inputMode="numeric" placeholder="Any" value={s.max} onChange={(e) => change({ max: e.target.value })} className={`${field} w-20`} /></label>
            <button type="button" onClick={clear} className="text-amber-300 hover:underline">Reset</button>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {([["solo", "Can get alone"], ["enchants", "Missing enchants"], ["done", "Show what's done"]] as const).map(([k, n]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={s[k]} onChange={(e) => change({ [k]: e.target.checked })} className="accent-amber-500" /> {n}</label>
            ))}
          </div>
        </div>
      )}
      {!view ? (
        <p className="mt-3 text-sm text-gray-400">{failed ? "Couldn't load upgrades right now." : "Checking every slot..."}</p>
      ) : view.why ? (
        <p className="mt-3 text-sm text-gray-400">{view.why}</p>
      ) : (
        <>
          <div aria-live="polite" className="mt-2 border-y border-neutral-700/70 py-1.5 text-xs text-gray-400">
            <p className="flex justify-between gap-3">
              <span>{missing} missing{enchants > 0 && <> · <button type="button" onClick={() => change({ enchants: !s.enchants })} className="text-amber-300 hover:underline">{s.enchants ? "back to gear" : `${enchants} ${enchants === 1 ? "enchant" : "enchants"} to add`}</button></>}</span>
              {!view.noGain && <span className="shrink-0">Damage gain <SourceMark k="estimate" about="A rough estimate against a raid boss" /></span>}
            </p>
            <p className="break-words">{view.suggested ? <>Suggested: {view.listName}. {characterName} has no {list === "bis" ? "BiS" : "Pre-BiS"} list saved.</> : <>From: {view.listName}</>}</p>
          </div>
          {failed && <p className="mt-1 text-xs text-amber-200">Couldn&apos;t refresh, so this may be a little old.</p>}
          {shown.length ? (
            <ul>{shown.map((r) => <Row key={`${list}${r.slot}`} r={r} gold={view.gold} wallet={wallet} enchants={s.enchants} noGain={!!view.noGain} />)}</ul>
          ) : missing === 0 && !filtered && !s.slot ? (
            <p className="py-4 text-center text-sm text-gray-300">Every slot on this list is done.</p>
          ) : (
            <p className="py-4 text-center text-sm text-gray-300">Nothing matches. <button type="button" onClick={clear} className="text-amber-300 underline">Clear filters</button></p>
          )}
          {compact && rows.length > PAGE && (
            <div className="flex items-center justify-between pt-1.5 text-xs text-gray-300">
              <button type="button" disabled={!start} onClick={() => setPage(start / PAGE - 1)} className="px-2 py-1 text-amber-300 disabled:opacity-40">‹ Prev</button>
              <span>{start + 1}–{Math.min(start + PAGE, rows.length)} of {rows.length}</span>
              <button type="button" disabled={start + PAGE >= rows.length} onClick={() => setPage(start / PAGE + 1)} className="px-2 py-1 text-amber-300 disabled:opacity-40">Next ›</button>
            </div>
          )}
          {!compact && (
            <details className="mt-3 text-xs text-gray-400">
              <summary className="cursor-pointer hover:text-gray-200">How this is worked out</summary>
              <div className="mt-2 space-y-1.5">
                <p>Each slot shows one target from the list. Other gear only shows when you open the slot, and never takes the target&apos;s place.</p>
                <p>Effort goes by {characterName}&apos;s own gold and reputation, who here can craft it, and how many runs give even odds of the drop. A dash means the site can&apos;t tell. Currencies like Reals and Marks are counted from {characterName}&apos;s last sync with addon 1.9.34 or newer.</p>
                {view.noGain ? <p>{view.noGain}</p> : <p>The gain is a rough estimate against a raid boss from weapon damage, attack power, crit and hit. It leaves out procs, Use effects, spell damage, mana and survival, so a target can be better than its number.</p>}
                {view.hit && <p>Hit: {view.hit.now}% now from gear, talents and race. {view.hit.need}% stops abilities missing a raid boss.</p>}
                <MarkKey show={["forever", "classic", "estimate"]} />
                {view.snapT && <p>Prices from {ago(view.snapT)}.</p>}
              </div>
            </details>
          )}
        </>
      )}
    </>
  );
  return compact ? body : <section id="upgrades" className="rounded bg-neutral-800 p-4">{body}</section>;
}

function How({ w, rep }: { w: Way; rep?: Pick["rep"] }) {
  if (w.how === "gold")
    return <span className="inline-flex flex-wrap items-center gap-x-1"><Money c={w.copper} /> {w.via === "auction" ? "at the auction house" : w.via === "vendor" ? `from ${w.who}` : <>in materials{w.who ? `, made by ${w.who}` : ""}</>}</span>;
  if (w.how === "rep") return rep ? <>{rep.faction} · {rep.standing}</> : <>Reputation</>;
  if (w.how === "tokens") return <><CurrencyCost price={w.price} purse={Object.fromEntries(w.price.flatMap((p, i) => (w.held[i] === null ? [] : [[p.name.toLowerCase(), w.held[i]!]])))} />{w.copper ? <> and <Money c={w.copper} /></> : null} from {w.from}</>;
  if (w.how === "reward") return <>{w.from}</>;
  if (w.how === "make") return <>{w.who ? `Crafted by ${w.who}` : `Crafted (${w.prof}), and nobody here can make it`}{w.short.length > 0 && ` · not enough for sale: ${w.short.slice(0, 3).join(", ")}`}</>;
  if (w.how === "unknown") return <>The site doesn&apos;t know where this comes from</>;
  const n = w.chance ? evenRuns(w.chance) : null;
  return (
    <>
      {w.quest ? `Quest: ${w.quest}` : w.boss}, <Link href={w.guide} className="text-amber-200 hover:underline">{w.place}</Link>
      {w.chance ? <> · <Chance text={`${Math.round(w.chance * 10) / 10}% drop`} forever={w.forever} /></> : null}
      {n && ` · even odds after ${n} ${n === 1 ? "run" : "runs"}${w.median && !w.raid ? `, about ${mins(w.median * n)}` : ""}`}
    </>
  );
}

// One short line for the closed row
function Brief({ p }: { p: Pick }) {
  const w = p.ways[0];
  if (w.how === "gold") return <span className="inline-flex flex-wrap items-center gap-x-1">{w.via === "auction" ? "Auction house" : w.via === "craft" ? "Crafting" : "Vendor"} · <Money c={w.copper} /></span>;
  if (w.how === "run") return <>{w.raid ? "Raid" : "Dungeon"} · {w.place}</>;
  if (w.how === "rep" && p.rep) return <>Reputation · {p.rep.faction} {p.rep.standing}</>;
  if (w.how === "tokens") {
    const short = w.price.flatMap((x, i) => (w.held[i] !== null && w.held[i]! < x.n ? [{ ...x, n: x.n - w.held[i]! }] : []));
    return <>Vendor · {short.length ? `${priceText(short)} to go` : priceText(w.price)}</>;
  }
  if (w.how === "make") return <>Crafting · {w.who ? "some materials aren't for sale" : "nobody here can make it"}</>;
  return <>Source unknown</>;
}

const NamePart = ({ id, name, color }: { id: number | null; name: string; color: string }) =>
  id ? <Link href={itemHref(id)} className="font-semibold hover:underline" style={{ color }}>{name}</Link> : <span className="font-semibold" style={{ color }}>{name}</span>;

function Row({ r, gold, wallet, enchants, noGain }: { r: SlotRow; gold: number; wallet: Wallet | null; enchants: boolean; noGain: boolean }) {
  const t = r.target;
  const e = r.enchant;
  const gain = enchants ? (e?.gain ?? null) : t.gain;
  return (
    <li className="border-b border-neutral-700/70 last:border-0">
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2.5 py-2.5 hover:bg-white/5 [&::-webkit-details-marker]:hidden">
          <ItemIcon src={t.icon} size={34} />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">{r.slot}{enchants && " enchant"}</p>
            {enchants && e ? <p className="break-words text-sm font-semibold text-green-400">{e.name}</p> : <p className="break-words text-sm font-semibold" style={{ color: t.color }}>{t.name}</p>}
            <p className="text-xs text-gray-400">{enchants && e ? <How w={e.way} /> : r.done ? "Equipped" : <Brief p={t} />}</p>
          </div>
          <div className="text-right text-xs">
            {!enchants && r.done ? <span className="font-bold text-emerald-300">Done</span> : (
              <>
                {!noGain && <span className={`block text-sm font-bold tabular-nums ${gain !== null && gain > 0 ? "text-emerald-300" : "text-gray-400"}`}>{gain === null ? "—" : signed(gain)}</span>}
                {!enchants && <span className="text-gray-400">{t.effort === null ? "Can't tell" : EFFORT[t.effort]}</span>}
              </>
            )}
          </div>
          <span aria-hidden="true" className="text-lg text-amber-300/80 group-open:rotate-90">›</span>
        </summary>
        <div className="mb-3 space-y-2 rounded bg-neutral-950/50 p-3 text-xs text-gray-300">
          {!r.done && (
            <>
              <p>Equipped: {r.worn ? <b style={{ color: r.worn.color }}>{r.worn.name}</b> : "nothing"}</p>
              <Facts p={t} gold={gold} wallet={wallet} />
            </>
          )}
          {e && <Enchant e={e} />}
          {r.alts.length > 0 && (
            <div className="border-t border-dashed border-neutral-600 pt-2">
              <p className="text-gray-400">Not on the list, but fits this slot</p>
              <ul className="mt-1 space-y-2">{r.alts.map((a) => <AltRow key={a.id} a={a} target={t} wallet={wallet} gold={gold} />)}</ul>
            </div>
          )}
          <p><Link href={itemHref(t.id)} className="text-amber-300 hover:underline">See {t.name}</Link></p>
        </div>
      </details>
    </li>
  );
}

function Aside({ cost, gold, wallet }: { cost: number | null; gold: number; wallet: Wallet | null }) {
  if (cost === null) return null;
  if (cost > gold) return <p className="flex flex-wrap items-center gap-x-1 text-amber-200"><Money c={cost - gold} /> short</p>;
  if (wallet && cost > wallet.free) return <p className="text-amber-200">Buying this would use gold you&apos;ve set aside in <Link href="/goals" className="underline">Gold Goals</Link></p>;
  return null;
}

function Facts({ p, gold, wallet }: { p: Pick; gold: number; wallet: Wallet | null }) {
  const friends = p.ways.flatMap((w) => (w.how === "run" ? w.friends : []));
  const kills = p.ways.find((w) => w.how === "run");
  return (
    <>
      <ul className="space-y-0.5">{p.ways.map((w, i) => <li key={i}>{i > 0 && <span className="text-gray-400">Or: </span>}<How w={w} rep={p.rep} /></li>)}</ul>
      <Aside cost={p.cost} gold={gold} wallet={wallet} />
      {p.rep && p.rep.left > 0 && <p className="text-amber-200">Needs {p.rep.standing} with {p.rep.faction}. {p.rep.known ? `Now ${p.rep.now}, with ${p.rep.left.toLocaleString("en-US")} to go.` : `No reputation with them on record, so ${p.rep.left.toLocaleString("en-US")} to go from Neutral.`}</p>}
      {p.rep && p.rep.left === 0 && <p className="text-emerald-300">{p.rep.faction} {p.rep.standing}: done</p>}
      {kills?.how === "run" && !!kills.kills && <p>{kills.kills} logged {kills.kills === 1 ? "kill" : "kills"} of {kills.boss} so far</p>}
      {friends.length > 0 && <p className="text-emerald-300">{names(friends)} {friends.length === 1 ? "needs" : "need"} something there too</p>}
      {p.changes.length > 0 && <p>{p.changes.join(", ")}</p>}
      {p.note && <p className="text-gray-400">{p.note}</p>}
      {p.setsGained.length > 0 && <p className="text-emerald-300">Completes {p.setsGained.join("; ")}</p>}
      {p.setsLost.length > 0 && <p className="text-red-300">Breaks {p.setsLost.join("; ")}</p>}
      {p.notCounted.length > 0 && <p className="text-gray-400">Not in the estimate: {p.notCounted.join(" ")}</p>}
    </>
  );
}

function Enchant({ e }: { e: EnchantPick }) {
  return (
    <div className="border-l-2 border-green-500/50 pl-2">
      <p>Enchant: <NamePart id={e.id} name={e.name} color="#1eff00" />{e.gain !== null && e.gain > 0 && <b className="text-emerald-300"> {signed(e.gain)}</b>}</p>
      <p>{e.label}{e.now ? `, instead of ${e.now}` : ""} · <How w={e.way} /></p>
      {e.uses && <p className="text-gray-400">{e.uses.n} of {e.uses.of} top raiders use it</p>}
      {e.replacing && <p className="text-amber-200">You&apos;ll replace this item with {e.replacing}, so it may be worth waiting</p>}
    </div>
  );
}

const WORTH = { skip: ["Skip it", "text-red-300"], think: ["Think twice", "text-amber-200"], fine: ["Fair stopgap", "text-emerald-300"] } as const;
function AltRow({ a, target, gold, wallet }: { a: Alt; target: Pick; gold: number; wallet: Wallet | null }) {
  const newlyLost = a.setsLost.filter((x) => !target.setsLost.includes(x)); // the target breaks the rest too
  return (
    <li>
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0"><NamePart id={a.id} name={a.name} color={a.color} /></span>
        {a.gain !== null && <span className="shrink-0 tabular-nums text-gray-200">{signed(a.gain)}</span>}
      </p>
      <p className="text-gray-400">{a.group === "temporary" ? "Temporary" : a.from}</p>
      <p><How w={a.ways[0]} rep={a.rep} /></p>
      {a.rep && a.rep.left > 0 && a.ways[0].how !== "rep" && <p>Needs {a.rep.standing} with {a.rep.faction}</p>}
      {newlyLost.length > 0 && <p className="text-red-300">Breaks {newlyLost.join("; ")}</p>}
      {a.verdict && <p className={WORTH[a.verdict.is][1]}><b>{WORTH[a.verdict.is][0]}:</b> {a.verdict.why}</p>}
      {a.verdict?.is !== "skip" && a.cost !== null && a.cost <= gold && <Aside cost={a.cost} gold={gold} wallet={wallet} />}
      {a.gain !== null && target.gain !== null && a.gain > target.gain && target.notCounted.length > 0 && <p className="text-gray-400">{target.name} has effects the estimate can&apos;t count</p>}
    </li>
  );
}
