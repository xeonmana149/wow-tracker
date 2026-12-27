"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_BUILDS, type BuildView, type GearSet, type SetsView, type Talents } from "../../../../lib/gearSets";
import { newSetId, readBuildLink, type BuildDraft } from "./useSets";

const tool = "text-xs text-amber-300 hover:underline disabled:text-gray-500 disabled:no-underline";

export const plannerHref = (character: string, q: { build?: string; set?: string } = {}) => `/gear/build?${new URLSearchParams({ who: character, ...q })}`;

export function Trees({ t, className = "" }: { t: Talents; className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-3 text-sm ${className}`}>
      {t.trees.map((x) => <span key={x.name} className={x.name === t.main ? "font-semibold text-amber-200" : "text-gray-300"}>{x.name} {x.points}</span>)}
    </p>
  );
}
export function BuildIcon({ t, size = 44 }: { t: Talents; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return t.icon ? <img src={`/talent-icons/${t.icon}.jpg`} alt="" width={size} height={size} className="shrink-0 self-start rounded border border-neutral-600" /> : <span className="shrink-0 self-start rounded border border-neutral-600 bg-neutral-900" style={{ width: size, height: size }} />;
}

export function BuildNotes({ b, level }: { b: BuildView; level: number }) {
  return (
    <>
      {b.is === "live" && <p className="text-xs text-green-400">✓ These are the talents they have now</p>}
      {b.is === "other" && <p className="text-xs text-green-400">✓ Matches their second spec</p>}
      {b.spent + 9 > level && <p className="text-xs text-gray-400">Needs level {b.spent + 9}</p>}
      {b.old && <p className="text-xs text-yellow-300">The game&apos;s talents have changed since this was saved. Open the planner to fix it.</p>}
    </>
  );
}

// What changes from the talents they have now
export function BuildDiff({ b, live }: { b: BuildView; live: Talents | null }) {
  if (!live) return <p className="mt-2 text-xs text-gray-400">Their talents haven&apos;t synced yet, so there&apos;s nothing to compare with.</p>;
  if (!b.diff.length) return <p className="mt-2 text-xs text-green-400">No differences from the talents they have now.</p>;
  const trees = [...new Set(b.diff.map((d) => d.tree))];
  return (
    <div className="mt-2 space-y-2 border-t border-neutral-700 pt-2 text-xs">
      <p className="text-gray-400">Changes from the talents they have now:</p>
      {trees.map((t) => (
        <div key={t}>
          <p className="font-semibold text-amber-200">{t}</p>
          <ul>{b.diff.filter((d) => d.tree === t).map((d) => (
            <li key={d.name} className="flex justify-between gap-2"><span className="text-gray-300">{d.name}</span><span className={d.then > d.now ? "text-green-400" : "text-red-300"}>{d.now} → {d.then}</span></li>
          ))}</ul>
        </div>
      ))}
    </div>
  );
}

// Paste a link to a talent build
export function ImportBuild({ cls, onAdd, onClose }: { cls: string; onAdd: (b: BuildDraft) => void; onClose: () => void }) {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [bad, setBad] = useState("");
  const field = "w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm";
  return (
    <form className="mt-3 space-y-2" onSubmit={(e) => {
      e.preventDefault();
      const r = readBuildLink(link, cls);
      if ("error" in r) return setBad(r.error);
      onAdd({ id: newSetId(), name: name.trim() || "Imported build", code: r.code });
      onClose();
    }}>
      <input autoFocus required aria-label="Talent build link" placeholder="Paste a talent build link" value={link} onChange={(e) => { setLink(e.target.value); setBad(""); }} className={field} />
      <input aria-label="Name for the build" placeholder="Name, like ZF Protection" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={field} />
      {bad && <p role="alert" className="text-xs text-red-300">{bad}</p>}
      <div className="flex gap-3"><button className="rounded bg-blue-600 px-3 py-1 text-sm text-white">Import</button><button type="button" onClick={onClose} className={tool}>Cancel</button></div>
    </form>
  );
}

// The talents that go with a gear set
export default function TalentCard({ set, view, saving, put, putBuild, go }: {
  set: GearSet; view: SetsView; saving: boolean; put: (s: GearSet) => Promise<void>; putBuild: (b: BuildDraft, attach?: string) => Promise<void>; go: (id: string) => void;
}) {
  const { mine, character } = view;
  const [change, setChange] = useState(false);
  const [paste, setPaste] = useState(false);
  const [compare, setCompare] = useState(false);
  const b = view.builds.find((x) => x.id === set.talents);
  const room = view.builds.length < MAX_BUILDS;
  const attach = (id: string | null) => { setChange(false); setCompare(false); void put({ ...set, talents: id }); };
  if (!mine && !b) return null;
  return (
    <section aria-label="Talent build" className="rounded bg-neutral-800 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Talent build</h2>
        {mine && b && <button type="button" className={tool} aria-expanded={change} onClick={() => setChange(!change)}>{change ? "Close" : "Change"}</button>}
      </div>
      {b ? (
        <div className="mt-2 flex gap-3">
          <BuildIcon t={b} />
          <div className="min-w-0"><p className="break-words font-semibold">{b.name}</p><Trees t={b} /><BuildNotes b={b} level={character.level} /></div>
        </div>
      ) : <p className="mt-1 text-sm text-gray-400">{saving && set.talents ? "Loading…" : "None yet. Attach one to see this set's full stats with those talents."}</p>}
      {view.live && b?.is !== "live" && <p className="mt-2 text-xs text-gray-400">{b ? "Now" : "Talents now"}: {view.live.main ?? "None"} · {view.live.trees.map((t) => t.points).join(" / ")}</p>}
      {mine && (change || !b) && (
        <div className="mt-3 space-y-2">
          {view.builds.length > 0 && (
            <select aria-label="Attach a talent build" value={b?.id ?? ""} onChange={(e) => attach(e.target.value || null)} className="w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm">
              <option value="">{b ? "No talent build" : "Attach a saved build…"}</option>
              {view.builds.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.trees.map((t) => t.points).join("/")})</option>)}
            </select>
          )}
          {room && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href={plannerHref(character.id, { set: set.id })} className={tool}>New build</Link>
              {view.live && <button type="button" className={tool} disabled={saving} onClick={() => { setChange(false); void putBuild({ id: newSetId(), name: `${view.live!.main ?? character.cls} (current)`, code: view.live!.code }, set.id); }}>Use my talents now</button>}
              <button type="button" className={tool} onClick={() => setPaste(true)}>Paste a link</button>
            </div>
          )}
          {paste && <ImportBuild cls={character.cls} onClose={() => { setPaste(false); setChange(false); }} onAdd={(d) => void putBuild(d, set.id)} />}
        </div>
      )}
      {b && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={mine ? plannerHref(character.id, { build: b.id, set: set.id }) : `/talents?class=${character.cls.toLowerCase()}&b=${b.code}`} className="rounded border border-amber-600/70 px-3 py-1 text-sm font-semibold text-amber-200 hover:bg-amber-500/10">Open planner</Link>
          <button type="button" className={tool} aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? "Hide changes" : "Compare"}</button>
          {mine && room && <button type="button" className={tool} disabled={saving} title="A copy for this set, so changing it leaves other sets alone" onClick={() => void putBuild({ id: newSetId(), name: `${b.name.slice(0, 52)} (copy)`, code: b.code }, set.id)}>Duplicate</button>}
          {mine && <button type="button" className={tool} title="Takes it off this set. The build is kept." onClick={() => attach(null)}>Detach</button>}
        </div>
      )}
      {b && compare && <BuildDiff b={b} live={view.live} />}
      {mine && view.builds.length > 0 && <button type="button" onClick={() => go("builds")} className={`mt-3 block ${tool}`}>All talent builds →</button>}
    </section>
  );
}
