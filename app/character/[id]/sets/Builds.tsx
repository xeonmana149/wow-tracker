"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_BUILDS, type BuildView, type SetsView } from "../../../../lib/gearSets";
import { BuildDiff, BuildIcon, BuildNotes, ImportBuild, plannerHref, Trees } from "./TalentCard";
import { newSetId, type BuildDraft } from "./useSets";

const tool = "text-xs text-amber-300 hover:underline disabled:text-gray-500 disabled:no-underline";

// Every talent build this character has saved
export default function Builds({ view, saving, putBuild, dropBuild, go }: { view: SetsView; saving: boolean; putBuild: (b: BuildDraft) => Promise<void>; dropBuild: (id: string) => Promise<void>; go: (id: string) => void }) {
  const [paste, setPaste] = useState(false);
  const { mine, character } = view;
  const room = view.builds.length < MAX_BUILDS;
  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">Talent builds</h2>
        {mine && room && (
          <span className="ml-auto flex gap-2">
            <button type="button" className="tab-btn" onClick={() => setPaste(!paste)}>Paste a link</button>
            <Link href={plannerHref(character.id)} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white">+ New build</Link>
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-gray-400">Plan as many as you like, then attach one to any gear set. Nothing here changes your talents in game.</p>
      {paste && <div className="max-w-md"><ImportBuild cls={character.cls} onClose={() => setPaste(false)} onAdd={(d) => void putBuild(d)} /></div>}
      {view.live && (
        <div className="mt-4 flex items-center gap-3 rounded border border-neutral-700/60 bg-neutral-900/70 p-3">
          <BuildIcon t={view.live} />
          <div className="min-w-0 flex-1"><p className="font-semibold">Talents now</p><Trees t={view.live} /></div>
          {mine && room && !view.builds.some((b) => b.is === "live") && <button type="button" className={tool} disabled={saving} onClick={() => void putBuild({ id: newSetId(), name: `${view.live!.main ?? character.cls} (current)`, code: view.live!.code })}>Save as a build</button>}
        </div>
      )}
      <ul className="mt-2 space-y-2">
        {view.builds.map((b) => <Row key={b.id} b={b} view={view} room={room} saving={saving} putBuild={putBuild} dropBuild={dropBuild} go={go} />)}
      </ul>
      {!view.builds.length && <p className="mt-3 text-sm text-gray-400">No builds saved yet.</p>}
    </section>
  );
}

function Row({ b, view, room, saving, putBuild, dropBuild, go }: { b: BuildView; view: SetsView; room: boolean; saving: boolean; putBuild: (b: BuildDraft) => Promise<void>; dropBuild: (id: string) => Promise<void>; go: (id: string) => void }) {
  const [compare, setCompare] = useState(false);
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState("");
  const { mine, character } = view;
  const on = view.sets.filter((s) => s.talents === b.id);
  const link = `/talents?class=${character.cls.toLowerCase()}&b=${b.code}`;
  return (
    <li className="rounded border border-neutral-700/60 bg-neutral-900/70 p-3">
      <div className="flex gap-3">
        <BuildIcon t={b} />
        <div className="min-w-0">
          <p className="break-words font-semibold">{b.name}</p>
          <Trees t={b} />
          <BuildNotes b={b} level={character.level} />
          <p className="mt-1 text-xs text-gray-400">{on.length ? <>Used by {on.map((s, i) => <span key={s.id}>{i ? ", " : ""}<button type="button" className="text-amber-300 hover:underline" onClick={() => go(s.id)}>{s.name}</button></span>)}</> : "Not on a gear set"}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={mine ? plannerHref(character.id, { build: b.id }) : link} className={tool}>{mine ? "Edit" : "Open"}</Link>
        <button type="button" className={tool} aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? "Hide changes" : "Compare"}</button>
        {mine && room && <button type="button" className={tool} disabled={saving} onClick={() => void putBuild({ id: newSetId(), name: `${b.name.slice(0, 52)} (copy)`, code: b.code })}>Duplicate</button>}
        <button type="button" className={tool} onClick={() => navigator.clipboard.writeText(location.origin + link).then(() => setSaid("Link copied."), () => setSaid("Couldn't copy the link."))}>Copy link</button>
        {mine && (sure ? (
          <span className="flex items-center gap-2 text-xs"><span>Delete this build for good?</span><button type="button" className="text-red-300 hover:underline" onClick={() => void dropBuild(b.id)}>Delete</button><button type="button" className="text-gray-300 hover:underline" onClick={() => setSure(false)}>Keep it</button></span>
        ) : <button type="button" className="text-xs text-red-300 hover:underline" onClick={() => setSure(true)}>Delete</button>)}
        {said && <span role="status" className="text-xs text-gray-300">{said}</span>}
      </div>
      {compare && <BuildDiff b={b} live={view.live} />}
    </li>
  );
}
