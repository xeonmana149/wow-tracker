"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buildPath, buildSummary, decodeBuild, encodeBuild } from "../../../lib/buildLink";
import type { SetsView } from "../../../lib/gearSets";
import { MAX_POINTS, type ClassData } from "../../../lib/talents";
import { loadSets, newSetId, saveBuild } from "../../character/[id]/sets/useSets";
import BuildTools from "../../talents/BuildTools";
import TalentTrees from "../../talents/TalentTrees";
import { useBuildHistory, useUndoKeys } from "../../talents/useBuildHistory";

export default function BuildEditor({ character, data, buildId, setId }: { character: { id: string; name: string }; data: ClassData; buildId: string | null; setId: string | null }) {
  const router = useRouter();
  const hist = useBuildHistory({});
  const { reset } = hist;
  const [view, setView] = useState<SetsView | null>(null);
  const [name, setName] = useState("");
  const [was, setWas] = useState({ name: "", code: "" });
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useUndoKeys(true, hist.undo, hist.redo);

  useEffect(() => {
    let alive = true;
    loadSets(character.id).then((r) => {
      if (!alive) return;
      if ("error" in r) return setMessage(r.error);
      const b = r.view.builds.find((x) => x.id === buildId);
      if (b) {
        reset(decodeBuild(data, b.code).ranks);
        setName(b.name);
        setWas({ name: b.name, code: b.code });
      }
      setView(r.view);
    });
    return () => { alive = false; };
  }, [character.id, buildId, data, reset]);

  const code = encodeBuild(data, hist.ranks);
  const { split, spent, main } = buildSummary(data, hist.ranks);
  const dirty = code !== was.code || (!!was.name && name.trim() !== was.name);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);

  const back = `/gear?${new URLSearchParams({ who: character.id, set: setId ?? "builds" })}`;
  const build = view?.builds.find((b) => b.id === buildId);
  const set = view?.sets.find((s) => s.id === setId);
  const sharing = build ? view!.sets.filter((s) => s.talents === build.id && s.id !== setId) : [];

  async function save(copy = false) {
    setBusy(true);
    setMessage("");
    const id = build && !copy ? build.id : newSetId();
    const title = name.trim() || `${main} build`;
    const r = await saveBuild(character.id, { id, name: copy && title === was.name ? `${title.slice(0, 52)} (copy)` : title, code }, set?.id);
    setBusy(false);
    if ("error" in r) return setMessage(r.error);
    setWas({ name: title, code });
    router.push(back);
  }

  return (
    <div>
      <Link href={back} className="text-sm text-amber-300 hover:underline">← {set ? set.name : "Talent builds"}</Link>
      <h1 className="mt-2 text-3xl font-bold">{build ? "Edit talent build" : "New talent build"}</h1>
      <p className="mt-1 text-gray-400">For {character.name}{set ? `, on the ${set.name} set` : ""}. This is a plan, so it doesn&apos;t change your talents in game.</p>
      {!view ? (
        message ? <p role="alert" className="mt-4 text-sm text-red-300">{message}</p> : <div className="mt-4 h-96 animate-pulse rounded bg-neutral-800" aria-label="Loading" />
      ) : !view.mine ? (
        <p className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-300">Only {character.name}&apos;s owner can save builds here. Log in, or <Link className="text-amber-300 hover:underline" href={buildPath(data, hist.ranks)}>try one without saving</Link>.</p>
      ) : buildId && !build ? (
        <p className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-300">That build isn&apos;t here any more. It may have been deleted.</p>
      ) : (
        <>
          <section className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3 rounded bg-neutral-800 p-4">
            <label className="min-w-0 flex-1 basis-56 text-sm text-gray-300">Name
              <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Like ZF Protection or Raid DPS" className="mt-1 block w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-gray-100" />
            </label>
            <p className="text-sm"><b className="text-amber-200">{main ?? data.class}</b> <span className="text-gray-300">{split}</span><span className="block text-xs text-gray-400">{MAX_POINTS - spent} {MAX_POINTS - spent === 1 ? "point" : "points"} left</span></p>
            <div className="flex flex-wrap gap-2">
              {build && dirty && <button type="button" disabled={busy || !spent} onClick={() => save(true)} className="tab-btn">Save as a copy</button>}
              <button type="button" disabled={busy || !spent || (!!build && !dirty)} onClick={() => save()} className="rounded bg-blue-600 px-4 py-1.5 text-sm text-white disabled:opacity-50">{busy ? "Saving…" : build ? "Save changes" : set ? "Save and attach" : "Save build"}</button>
            </div>
            {sharing.length > 0 && <p className="basis-full text-xs text-yellow-300">{sharing.map((s) => s.name).join(", ")} {sharing.length === 1 ? "uses" : "use"} this build too, so changes show there as well. Save as a copy to keep {sharing.length === 1 ? "it" : "them"} as {sharing.length === 1 ? "it is" : "they are"}.</p>}
          </section>
          <p role="status" className="mt-2 text-sm text-red-300 empty:hidden">{message}</p>
          <BuildTools history={hist} canEdit removing={removing} onRemoving={setRemoving} path={buildPath(data, hist.ranks)} />
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {view.live && view.live.code !== code && <button type="button" className="text-amber-300 hover:underline" onClick={() => hist.set(decodeBuild(data, view.live!.code).ranks)}>Start from the talents they have now</button>}
            {spent > 0 && <button type="button" className="text-amber-300 hover:underline" onClick={() => hist.set({})}>Clear</button>}
          </div>
          <TalentTrees data={data} ranks={hist.ranks} locked={{}} left={MAX_POINTS - spent} canEdit removing={removing} idPrefix="gear" onChange={(r) => { setMessage(""); hist.set(r); }} onRefused={setMessage} />
          <p className="mt-3 text-center text-xs text-gray-500">Click adds a point; right-click or Shift-click removes one.</p>
        </>
      )}
    </div>
  );
}
