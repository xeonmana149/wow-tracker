"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buildPath, buildSummary, encodeBuild, type SharedBuild as Shared } from "../../lib/buildLink";
import { supabase } from "../../lib/supabase";
import { MAX_POINTS, type ClassData } from "../../lib/talents";
import BuildTools from "./BuildTools";
import TalentTrees from "./TalentTrees";
import { useBuildHistory, useUndoKeys } from "./useBuildHistory";

// A build from a link. Anyone can change it here without touching the one they
// were sent; nothing is saved.
export default function SharedBuild({ data, shared }: { data: ClassData; shared: Shared }) {
  const hist = useBuildHistory(shared.ranks);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");
  const [mine, setMine] = useState<{ id: string; name: string }[]>([]);
  useUndoKeys(true, hist.undo, hist.redo);

  useEffect(() => {
    let gone = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data: rows } = await supabase
        .from("characters")
        .select("id, name")
        .eq("user_id", auth.user.id)
        .eq("class", data.class)
        .order("level", { ascending: false });
      if (!gone) setMine(rows ?? []);
    })();
    return () => {
      gone = true;
    };
  }, [data.class]);

  const { split, spent, main } = buildSummary(data, hist.ranks);
  const code = encodeBuild(data, hist.ranks);
  const sent = encodeBuild(data, shared.ranks);
  const changed = sent !== "" && code !== sent;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-neutral-900 px-4 py-3">
        <div>
          <h2 className="text-xl font-bold text-amber-50">
            {main ? `${main} ` : ""}
            {data.class}
          </h2>
          <p className="text-sm text-gray-400">{split}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-amber-100">Points left</span>
          <span className="rounded border border-amber-800 bg-neutral-950 px-5 py-1 text-2xl font-bold">{Math.max(0, MAX_POINTS - spent)}</span>
        </div>
      </div>

      {(shared.missing > 0 || shared.broken) && (
        <p className="mt-2 rounded bg-neutral-900 px-3 py-2 text-sm text-yellow-500">
          {shared.missing > 0
            ? "Part of this link doesn't match the current talents. The link may be cut short, or the game's talents have changed since it was made."
            : "The game's talents have changed since this link was made, so this build can't be learned exactly as shown."}
        </p>
      )}

      <BuildTools history={hist} canEdit removing={removing} onRemoving={setRemoving} path={buildPath(data, hist.ranks)} />

      {changed && (
        <p className="mt-2 text-sm text-gray-300">
          You&apos;ve changed this build.{" "}
          <button type="button" onClick={() => hist.set(shared.ranks)} className="text-amber-300 hover:underline">
            Go back to the one you were sent
          </button>
        </p>
      )}

      <TalentTrees
        data={data}
        ranks={hist.ranks}
        locked={{}}
        left={MAX_POINTS - spent}
        canEdit
        removing={removing}
        idPrefix="shared"
        onChange={(next) => {
          setMessage("");
          hist.set(next);
        }}
        onRefused={setMessage}
      />

      <p role="status" className="mt-3 text-center text-sm text-red-400">
        {message}
      </p>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={() => hist.set({})} disabled={spent === 0} className="rounded bg-neutral-700 px-4 py-2 text-white disabled:opacity-40">
          Clear
        </button>
        {spent > 0 &&
          mine.map((c) => (
            <Link key={c.id} href={`/character/${c.id}/talents?build=${code}`} className="rounded bg-blue-600 px-4 py-2 text-white">
              Open in {c.name}&apos;s plan
            </Link>
          ))}
      </div>
      <p className="mt-2 text-center text-xs text-gray-500">
        Click adds a point; right-click or Shift-click removes one. Nothing here is saved, so copy the link to keep your version.
      </p>
    </div>
  );
}
