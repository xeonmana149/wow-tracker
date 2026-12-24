"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import type { PlannerData } from "../../lib/goalTypes";
import { MAX_LEVEL } from "../../lib/progress";
import { supabase } from "../../lib/supabase";
import type { UpgradeView } from "../../lib/upgradeMath";
import { readWho, rememberWho } from "../../lib/whoCookie";
import { CLASS_COLORS } from "../CharacterRow";
import LocalTime from "../LocalTime";
import { Money } from "../auction/ui";
import NoticeList from "../dashboard/NoticeList";
import { loadNotices } from "../dashboard/notices";
import { TIMES, WANTS, type Want } from "../dashboard/tonightPlan";
import type { DashboardData, DashboardParse } from "../dashboard/types";
import { useTonight } from "../dashboard/useTonight";
import { mins } from "../planner/planning";
import PriceCheck from "./PriceCheck";

// A narrow page to leave open on a second monitor while playing (2026-12-24).
// It has none of the site's menus, asks for news every ten minutes while it
// can be seen, and opens its links in an ordinary tab so it stays put.
const EVERY = 10 * 60_000;
type Mine = { id: string; name: string; class: string; level: number; faction: string | null; money_copper: number | null; xp: number | null; xp_max: number | null; character_type: string | null };

const KEY = "wft-compact";
type Saved = { folded: string[]; place: string | null };
function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    return { folded: Array.isArray(s?.folded) ? s.folded.filter((x) => typeof x === "string") : [], place: typeof s?.place === "string" ? s.place : null };
  } catch {
    return { folded: [], place: null };
  }
}

function openOutside(e: MouseEvent) {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const a = (e.target as HTMLElement).closest("a");
  if (!a || a.target) return;
  e.preventDefault();
  e.stopPropagation();
  window.open(a.href, "wft-main")?.focus();
}

export default function Compact() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [list, setList] = useState<Mine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [at, setAt] = useState<string | null>(null);

  useEffect(() => {
    // The wait is because Supabase can't be called from inside its own callback
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setTimeout(() => setUser(s?.user.id ?? null), 0));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    loadNotices(user);
    supabase
      .from("characters")
      .select("id, name, class, level, faction, money_copper, xp, xp_max, character_type")
      .eq("user_id", user)
      .order("level", { ascending: false })
      .then(({ data, error }) => {
        if (!alive) return;
        setFailed(!!error);
        if (error) return;
        setList(data as Mine[]);
        setWho((w) => w ?? readWho());
        setAt(new Date().toISOString());
      });
    return () => {
      alive = false;
    };
  }, [user, round]);

  useEffect(() => {
    let last = Date.now();
    const next = () => {
      if (document.hidden || Date.now() - last < EVERY) return;
      last = Date.now();
      setRound((n) => n + 1);
    };
    const id = setInterval(next, 30_000);
    document.addEventListener("visibilitychange", next);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", next);
    };
  }, []);

  const c = list?.find((x) => x.id === who) ?? list?.find((x) => x.character_type === "Main") ?? list?.[0];
  return (
    <main onClickCapture={openOutside} className="mx-auto max-w-[560px] space-y-3 p-3 text-sm">
      {user === null ? (
        <div className="rounded-lg border border-neutral-700 bg-neutral-900/85 p-4">
          <h1 className="text-lg font-bold">Compact view</h1>
          <p className="mt-1 text-gray-300">Log in on the main site to see your characters here.</p>
          <Link href="/login" className="tab-btn mt-3 inline-block">Log in</Link>
        </div>
      ) : failed && !list ? (
        <p className="text-gray-300">Your characters couldn&apos;t load. <button type="button" onClick={() => setRound(round + 1)} className="text-amber-300 underline">Try again</button></p>
      ) : !list ? (
        <div className="h-24 animate-pulse rounded-lg border border-neutral-700 bg-neutral-900/60" aria-label="Loading" />
      ) : !c ? (
        <p className="text-gray-300">No characters yet. <Link href="/" className="text-amber-300 hover:underline">Set up syncing on the dashboard</Link></p>
      ) : (
        <>
          <header className="rounded-lg border border-neutral-700 bg-neutral-900/85 p-3">
            <h1 className="sr-only">Compact view</h1>
            <div className="flex items-center gap-2">
              <select
                aria-label="Playing"
                value={c.id}
                onChange={(e) => { rememberWho(e.target.value); setWho(e.target.value); }}
                className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-base font-bold"
                style={{ color: CLASS_COLORS[c.class] }}
              >
                {list.map((x) => <option key={x.id} value={x.id} style={{ color: CLASS_COLORS[x.class] }}>{x.name} ({x.level})</option>)}
              </select>
              <span className="shrink-0 font-semibold"><Money c={c.money_copper ?? 0} /></span>
            </div>
            {c.level < MAX_LEVEL && !!c.xp_max && (
              <div className="mt-2 flex items-center gap-2 text-xs text-gray-300">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-800"><span className="block h-full bg-violet-400" style={{ width: `${Math.min(100, (100 * (c.xp ?? 0)) / c.xp_max)}%` }} /></span>
                {Math.round((100 * (c.xp ?? 0)) / c.xp_max)}% to {c.level + 1}
              </div>
            )}
            <p className="mt-2 flex justify-between text-xs text-gray-400">
              <span>{at && <>Checked at <LocalTime iso={at} opts={{ hour: "numeric", minute: "2-digit" }} /></>}</span>
              <button type="button" onClick={() => setRound(round + 1)} className="text-amber-300 hover:underline">Refresh</button>
            </p>
          </header>
          <PriceCheck faction={c.faction} />
          <NoticeList />
          <ForCharacter key={c.id} c={c} round={round} />
        </>
      )}
    </main>
  );
}

function Section({ id, title, href, saved, fold, children }: { id: string; title: string; href?: string; saved: Saved; fold: (id: string) => void; children: ReactNode }) {
  const open = !saved.folded.includes(id);
  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-900/85 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 flex-1">
          <button type="button" aria-expanded={open} onClick={() => fold(id)} className="flex w-full items-center gap-2 py-0.5 text-left font-bold">
            <span aria-hidden="true" className={`text-xs text-gray-400 ${open ? "rotate-90" : ""}`}>▶</span>{title}
          </button>
        </h2>
        {href && open && <Link href={href} className="text-xs text-amber-300 hover:underline">More</Link>}
      </div>
      {open && <div className="pt-1">{children}</div>}
    </section>
  );
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="pb-1 text-gray-400">{children}</p>;

function ForCharacter({ c, round }: { c: Mine; round: number }) {
  const capped = c.level >= MAX_LEVEL;
  const [saved, setSaved] = useState(readSaved);
  const keep = (s: Saved) => {
    setSaved(s);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window: lasts until it's closed */ }
  };
  const fold = (id: string) => keep({ ...saved, folded: saved.folded.includes(id) ? saved.folded.filter((x) => x !== id) : [...saved.folded, id] });

  const [data, setData] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [parse, setParse] = useState<DashboardParse | null>(null);
  const [ups, setUps] = useState<UpgradeView | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    const get = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    get(`/api/dashboard?who=${c.id}`).then((d) => { if (alive) { setData(d); setFailed(false); } }, () => alive && setFailed(true));
    if (capped) get(`/api/upgrades?character=${c.id}`).then((u) => alive && setUps(u), () => alive && setUps((u) => u ?? "failed"));
    return () => { alive = false; };
  }, [c.id, capped, round]);
  // Parses change rarely and Warcraft Logs only answers so often, so once is enough
  useEffect(() => {
    let alive = true;
    fetch(`/api/dashboard?who=${c.id}&part=parse`).then((r) => (r.ok ? r.json() : null)).then((p) => alive && p && setParse(p), () => {});
    return () => { alive = false; };
  }, [c.id]);

  const [minutes, setMinutes] = useState<number>(60);
  const [want, setWant] = useState<Want>("any");
  const t = useTonight({ characterId: c.id, market: data?.market ?? null, parse, minutes, want, round });
  const pick = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-gray-100";
  const box = { saved, fold };

  return (
    <>
      {capped && (
        <Section id="tonight" title="Tonight" href="/" {...box}>
          <div className="mb-1 flex gap-2">
            <select aria-label="Time you have" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={pick}>{TIMES.map((x) => <option key={x.minutes} value={x.minutes}>{x.name}</option>)}</select>
            <select aria-label="What you want to do" value={want} onChange={(e) => setWant(e.target.value as Want)} className={`${pick} min-w-0 flex-1`}>{WANTS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </div>
          {t.failed ? <Quiet>Couldn&apos;t load suggestions.</Quiet> : t.data && !t.me ? <Quiet>No suggestions for a hidden character.</Quiet> : !t.ideas ? <Quiet>Loading...</Quiet> : !t.ideas.length ? <Quiet>Nothing to suggest for that right now.</Quiet> : (
            <ol className="divide-y divide-neutral-800">
              {t.ideas.slice(0, 3).map((x) => (
                <li key={x.key} className="py-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <b className="min-w-0">{x.href ? <Link href={x.href} className="hover:underline">{x.title}</Link> : x.title}</b>
                    <span className="shrink-0 text-xs text-gray-300">{x.quick ? "quick stop" : x.secs === null ? "time unknown" : mins(x.secs)}</span>
                  </div>
                  <p className="text-xs"><span className={x.copper !== null ? "text-emerald-300" : "text-gray-200"}>{x.gain}{x.estimate ? " (estimate)" : ""}</span>{x.long && <span className="text-amber-300"> · longer than you have</span>}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}

      {t.data && t.data.people.length > 0 && (
        <Section id="drops" title="Who needs what" href="/planner" {...box}>
          <Drops data={t.data} me={c.id} place={saved.place} setPlace={(place) => keep({ ...saved, place })} />
        </Section>
      )}

      {capped && (
        <Section id="upgrades" title="Next upgrades" href={`/character/${c.id}#goals`} {...box}>
          {!ups ? <Quiet>Weighing them up...</Quiet> : ups === "failed" ? <Quiet>Couldn&apos;t rank upgrades right now.</Quiet> : !ups.supported ? <Quiet>{ups.why}</Quiet> : !ups.upgrades.length ? <Quiet>Nothing left that adds damage by the estimate.</Quiet> : (
            <ul className="divide-y divide-neutral-800">
              {ups.upgrades.slice(0, 3).map((u) => (
                <li key={u.key} className="flex items-baseline gap-2 py-1.5">
                  <b className="w-4 shrink-0 text-amber-200" title="Priority">{u.tier}</b>
                  <span className="min-w-0 flex-1">
                    <span style={{ color: u.color }}>{u.name}</span> <span className="text-xs text-gray-400">{u.slot}{u.kind === "enchant" ? " enchant" : ""}</span>
                    <span className="block text-xs text-gray-300">
                      {u.way.how === "gold" ? <Money c={u.way.copper} /> : u.way.how === "run" ? [u.way.boss ?? u.way.quest, u.way.place].filter(Boolean).join(", ") : u.way.how === "tokens" ? `${u.way.n} ${u.way.token}` : u.way.how === "reward" ? u.way.from : u.way.text}
                    </span>
                  </span>
                  <span className="shrink-0 text-emerald-300">+{u.gain}%</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <Section id="runs" title="Latest runs" href={`/character/${c.id}/runs`} {...box}>
        {!data ? <Quiet>{failed ? "Couldn't load your runs." : "Loading..."}</Quiet> : !data.runs ? <Quiet>Couldn&apos;t load your runs.</Quiet> : !data.runs.length ? <Quiet>{c.name} has no recorded runs yet.</Quiet> : (
          <ul className="divide-y divide-neutral-800">
            {data.runs.slice(0, 3).map((r) => (
              <li key={r.id}>
                <Link href={`/runs?run=${r.id}`} className="flex items-baseline justify-between gap-3 py-1.5 hover:text-amber-200">
                  <span className="min-w-0"><b>{r.place}</b><span className="block text-xs text-gray-400"><LocalTime iso={r.start} opts={{ weekday: "short", hour: "numeric", minute: "2-digit" }} /> · {mins(r.duration)}</span></span>
                  <span className="shrink-0 text-right">{r.killed}{r.total ? `/${r.total}` : ""} {r.killed === 1 && !r.total ? "boss" : "bosses"}{r.wipes > 0 && <span className="block text-xs text-gray-400">{r.wipes} {r.wipes === 1 ? "wipe" : "wipes"}</span>}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

// Which boss drops something one of the group is after, for one place
function Drops({ data, me, place, setPlace }: { data: PlannerData; me: string; place: string | null; setPlace: (p: string) => void }) {
  const by = useMemo(() => {
    const out = new Map<string, { key: string; from: string; item: string; color: string | null; chance: number | null; who: string; mine: boolean; own: boolean }[]>();
    for (const p of data.people)
      for (const g of p.goals)
        if (g.at) out.set(g.at.place, [...(out.get(g.at.place) ?? []), { key: `${p.id}${g.itemId}${g.slot}`, from: g.at.boss ?? `Quest: ${g.at.quest}`, item: g.name, color: g.color, chance: g.at.chance, who: p.name, mine: p.id === me, own: p.from === "list" }]);
    return out;
  }, [data, me]);
  const places = [...by.keys()].sort();
  const start = [...by].sort((a, b) => Number(b[1].some((x) => x.mine)) - Number(a[1].some((x) => x.mine)) || b[1].length - a[1].length)[0]?.[0];
  if (!start) return <Quiet>Nobody needs anything from a dungeon or raid.</Quiet>;
  const at = place && by.has(place) ? place : start;
  const drops = [...by.get(at)!].sort((a, b) => a.from.localeCompare(b.from) || Number(b.mine) - Number(a.mine));
  return (
    <>
      <select aria-label="Dungeon or raid" value={at} onChange={(e) => setPlace(e.target.value)} className="mb-1 w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-gray-100">{places.map((p) => <option key={p}>{p}</option>)}</select>
      <ul className="divide-y divide-neutral-800">
        {drops.map((d, i) => (
          <li key={d.key} className="py-1.5">
            {d.from !== drops[i - 1]?.from && <p className="text-xs text-gray-400">{d.from}</p>}
            <p className="flex items-baseline justify-between gap-3"><span className="min-w-0" style={{ color: d.color ?? undefined }}>{d.item}</span><span className={`shrink-0 text-xs ${d.mine ? "font-bold text-amber-200" : "text-gray-200"}`}>{d.mine ? "You" : d.who}</span></p>
          </li>
        ))}
      </ul>
      {drops.some((d) => !d.own) && <p className="pt-1 text-xs text-gray-400">Anyone without their own Pre-BiS list is going by a guide&apos;s set.</p>}
    </>
  );
}
