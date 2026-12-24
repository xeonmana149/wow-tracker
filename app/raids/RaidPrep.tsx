"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MAX_NOTE, toSort, type Answer, type Choice, type Going, type PlanView, type PrepView } from "../../lib/raidPrep";
import { ROLE_LABEL, type Role } from "../../lib/runRole";
import { RUN_CLASS_COLORS } from "../../lib/runs";
import { Panel } from "../auction/ui";
import { GearScoreText } from "../Look";
import ListToggle, { useListKind } from "../ListToggle";
import { callRaids, when, type Reply } from "./api";

const FIELD = "mt-1 block rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100";
const MAIN = "rounded border border-amber-600/70 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-40";
const KEYED = {
  yes: "Attuned",
  bank: "Attuned, but the Drakefire Amulet is in the bank",
  lost: "Quests done, but no Drakefire Amulet in their bags or bank",
  no: "Not attuned",
  unknown: "Attunement not known until they sync with tracker addon 1.9.34",
} as const;
const COMING = { yes: "Coming", maybe: "Maybe", no: "Not coming" } as const;
// What a date-and-time box wants, in the visitor's own time
const local = (t: number) => new Date(t * 1000 - new Date(t * 1000).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const unix = (s: string) => Math.floor(new Date(s).getTime() / 1000);

type Send = (method: "POST" | "PATCH" | "DELETE", body: unknown) => Promise<boolean>;

export default function RaidPrep() {
  const kind = useListKind();
  const [view, setView] = useState<{ data: PrepView; at: number } | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const take = useCallback((a: Reply) => {
    if (a.ok) setView({ data: a.data, at: Date.now() / 1000 });
    setSignedOut(!a.ok && a.signedOut);
    setError(a.ok || a.signedOut ? "" : a.error);
    return a.ok;
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === "visible") callRaids().then((a) => alive && take(a));
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [take, kind]);

  const send: Send = async (method, body) => {
    setBusy(true);
    const ok = take(await callRaids(method, body));
    setBusy(false);
    return ok;
  };

  if (signedOut) return <p className="mt-6 text-gray-400"><Link href="/login" className="text-amber-200 hover:underline">Log in</Link> to see planned raids and add yours.</p>;
  if (!view) return <p role={error ? "alert" : undefined} className={`mt-6 ${error ? "text-red-400" : "text-gray-400"}`}>{error || "Loading the raids..."}</p>;
  const { data, at } = view;
  if (!data.canPlan) return <p className="mt-6 text-gray-400">You need a level 60 character on the site to plan raids.</p>;
  // Eight hours in, it's over
  const next = data.plans.filter((p) => p.at > at - 8 * 3600);
  const past = data.plans.filter((p) => !next.includes(p)).reverse();
  return (
    <div className="mt-4 space-y-4">
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-400">Loot from everyone&apos;s <ListToggle /> list</div>
      <NewRaid places={data.places} busy={busy} send={send} />
      {next.length === 0 && <p className="text-gray-400">No raids planned yet.</p>}
      {next.map((p) => <Raid key={p.id} p={p} me={data.me} characters={data.characters} started={p.at < at} busy={busy} send={send} />)}
      {past.length > 0 && (
        <Panel>
          <h2 className="text-lg font-bold">Last seven days</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {past.map((p) => <li key={p.id}><strong>{p.place}</strong> <span className="text-gray-400">{when(p.at)}</span> <After p={p} /></li>)}
          </ul>
        </Panel>
      )}
      <p className="text-xs text-gray-500">
        Only people with a level 60 character here can see this. Enchants and gear are from each character&apos;s last sync. The site can&apos;t see raid lockouts or bags, so lockouts and consumables are what each person ticks. There are no in-game or Discord alerts, only a line on the dashboard.
      </p>
    </div>
  );
}

function NewRaid({ places, busy, send }: { places: string[]; busy: boolean; send: Send }) {
  const [place, setPlace] = useState(places[0] ?? "");
  const [at, setAt] = useState("");
  const [note, setNote] = useState("");
  return (
    <Panel>
      <h2 className="text-lg font-bold">Plan a raid</h2>
      <form
        className="mt-2 flex flex-wrap items-end gap-3 text-sm text-gray-300"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send("POST", { place, at: unix(at), note })) {
            setAt("");
            setNote("");
          }
        }}
      >
        <label>Raid
          <select value={place} onChange={(e) => setPlace(e.target.value)} className={FIELD}>{places.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        <label>Starts (your time)
          <input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} className={FIELD} />
        </label>
        <label className="min-w-0 flex-1 basis-48">Note (optional)
          <input value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} placeholder="Meet at the entrance" className={`${FIELD} w-full`} />
        </label>
        <button disabled={busy || !at} className={MAIN}>Plan it</button>
      </form>
    </Panel>
  );
}

function After({ p }: { p: PlanView }) {
  if (!p.run) return <span className="text-gray-400">No log uploaded yet. It appears here once a tracker that was logging syncs.</span>;
  return (
    <span>
      Logged. <Link href={`/runs?tab=raids&run=${p.run.id}`} className="text-amber-300 hover:underline">Open the run</Link>
      {" · "}
      <Link href={`/character/${p.run.character}/runs/${p.run.id}`} className="text-amber-300 hover:underline">Match its Warcraft Logs report</Link>
    </span>
  );
}

function Raid({ p, me, characters, started, busy, send }: { p: PlanView; me: string; characters: Choice[]; started: boolean; busy: boolean; send: Send }) {
  const [moving, setMoving] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const mine = p.answers.find((a) => a.user === me) ?? null;
  const sort = toSort(p);
  const order = { yes: 0, maybe: 1, no: 2 };
  const people = [...p.answers].sort((a, b) => order[a.coming] - order[b.coming]);
  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{p.place}</h2>
          <p className="text-sm text-gray-300">{when(p.at)} <span className="text-gray-500">· planned by {p.by}</span></p>
          {p.note && <p className="mt-1 text-sm text-gray-300">{p.note}</p>}
        </div>
        {p.mine && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {moving === null ? (
              <button type="button" disabled={busy} onClick={() => setMoving(local(p.at))} className="tab-btn">Change time</button>
            ) : (
              <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send("PATCH", { id: p.id, at: unix(moving) })) setMoving(null); }}>
                <input type="datetime-local" required aria-label="New start time" value={moving} onChange={(e) => setMoving(e.target.value)} className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-gray-100" />
                <button disabled={busy} className={MAIN}>Save</button>
                <button type="button" onClick={() => setMoving(null)} className="tab-btn">Keep it</button>
              </form>
            )}
            {sure ? (
              <button type="button" disabled={busy} onClick={() => send("DELETE", { id: p.id })} className="rounded border border-red-500/70 px-3 py-1.5 font-semibold text-red-300">Really call it off?</button>
            ) : (
              <button type="button" disabled={busy} onClick={() => setSure(true)} className="tab-btn">Call it off</button>
            )}
          </div>
        )}
      </div>

      {started ? (
        <p className="mt-3 text-sm"><After p={p} /></p>
      ) : (
        <div className="mt-3 rounded border border-neutral-700 p-3 text-sm">
          <h3 className="font-semibold">{sort.length ? "Still to sort" : p.answers.some((a) => a.coming === "yes") ? "All sorted" : "Nobody is coming yet"}</h3>
          {sort.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-300">{sort.map((s) => <li key={s}>{s}</li>)}</ul>}
        </div>
      )}

      <Mine key={JSON.stringify(mine)} p={p} mine={mine} characters={characters} busy={busy} send={send} />

      <ul className="mt-3">
        {people.map((a) => <Row key={a.user} a={a} moved={a.at !== p.at} />)}
      </ul>
    </Panel>
  );
}

function Mine({ p, mine, characters, busy, send }: { p: PlanView; mine: Going | null; characters: Choice[]; busy: boolean; send: Send }) {
  const [a, setA] = useState<Omit<Answer, "coming" | "at">>(mine ?? { character: characters[0].id, role: characters[0].role, supplies: false, locked: false, logs: false });
  const who = characters.find((c) => c.id === a.character) ?? characters[0];
  const save = (coming: Answer["coming"], next = a) => send("PATCH", { id: p.id, answer: { coming, character: next.character, role: next.role, supplies: next.supplies, locked: next.locked, logs: next.logs } });
  // Once you've answered, changes save themselves
  const change = (x: Partial<typeof a>) => {
    const next = { ...a, ...x };
    setA(next);
    if (mine) save(mine.coming, next);
  };
  const tick = (k: "supplies" | "locked" | "logs", label: string) => (
    <label className="flex items-center gap-2"><input type="checkbox" checked={a[k]} disabled={busy} onChange={(e) => change({ [k]: e.target.checked })} className="h-4 w-4 accent-amber-500" />{label}</label>
  );
  return (
    <fieldset className="mt-3 rounded border border-neutral-700 p-3 text-sm">
      <legend className="px-1 font-semibold">Your answer</legend>
      <div className="flex flex-wrap items-center gap-2">
        {(["yes", "maybe", "no"] as const).map((c) => (
          <button key={c} type="button" disabled={busy} aria-pressed={mine?.coming === c && mine.at === p.at} onClick={() => save(c)} className={`tab-btn disabled:opacity-60 ${mine?.coming === c && mine.at === p.at ? "tab-btn-active" : ""}`}>{COMING[c]}</button>
        ))}
        {mine && mine.at !== p.at && <span className="text-amber-300">The time changed after you answered. Answer again.</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-gray-300">
        {characters.length > 1 && (
          <label>Character{" "}
            <select value={who.id} disabled={busy} onChange={(e) => { const c = characters.find((x) => x.id === e.target.value)!; change({ character: c.id, role: c.role }); }} className="ml-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1">
              {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label>Role{" "}
          <select value={a.role} disabled={busy} onChange={(e) => change({ role: e.target.value as Role })} className="ml-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1">
            {who.canBe.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        {tick("supplies", "Consumables ready")}
        {tick("logs", "I'll log it")}
        {tick("locked", "I'm locked out")}
        <Link href="/plans?tab=raid" className="text-amber-300 hover:underline">Plan consumables</Link>
      </div>
    </fieldset>
  );
}

function Row({ a, moved }: { a: Going; moved: boolean }) {
  const c = a.check;
  return (
    <li className="grid gap-x-4 gap-y-1 border-t border-neutral-800 py-3 text-sm md:grid-cols-[14rem_1fr]">
      <div>
        <Link href={`/character/${a.character}`} className="font-semibold hover:underline" style={{ color: RUN_CLASS_COLORS[a.cls] }}>{a.name}</Link>
        <span className="text-sm text-gray-400"><GearScoreText id={a.character} /></span>
        <p className={a.coming === "yes" ? "text-green-300" : a.coming === "maybe" ? "text-amber-300" : "text-gray-500"}>
          {COMING[a.coming]}{a.coming !== "no" && ` · ${ROLE_LABEL[a.role]}`}
        </p>
        {moved && <p className="text-xs text-amber-300">Answered before the time changed</p>}
      </div>
      {a.coming !== "no" && c && (
        <ul className="space-y-0.5 text-gray-300">
          <li>{a.supplies ? "Consumables ready" : "Consumables not ready"}{a.logs ? " · logging it" : ""}{a.locked ? <span className="text-red-300"> · locked out</span> : null}</li>
          {c.attuned && <li className={c.attuned === "yes" ? undefined : c.attuned === "unknown" ? "text-gray-500" : "text-amber-300"}>{KEYED[c.attuned]}</li>}
          <li>{!c.gearKnown ? "Gear hasn't synced yet" : c.noEnchant.length ? <span className="text-amber-300">No enchant on: {c.noEnchant.join(", ")}</span> : "Every slot checked is enchanted"} · <Link href={`/character/${a.character}/ready`} className="text-amber-300 hover:underline">Raid checklist</Link></li>
          <li>
            {c.loot.length ? <>{c.lootFrom === "set" ? "Suggested loot" : "After"}: {c.loot.map((l, i) => (
              <span key={`${l.id}-${i}`}>{i > 0 && ", "}<Link href={`/auction/item/${l.id}`} className="hover:underline" style={{ color: l.color ?? undefined }}>{l.name}</Link>{l.boss && <span className="text-gray-500"> ({l.boss})</span>}</span>
            ))}</> : c.lootFrom === "list" ? "Nothing on their list drops here" : "Nothing on the guide's list drops here"}
          </li>
          <li className="text-gray-500">{c.last ? `Last logged here ${when(c.last.t)}, ${c.last.kills} ${c.last.kills === 1 ? "boss" : "bosses"} killed` : "No logged run here yet"}</li>
        </ul>
      )}
    </li>
  );
}
