"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { type ClassData, type Ranks, MAX_POINTS, keyOf, pointsForLevel, totalPoints } from "../../../../lib/talents";
import { adjustStats, buildBonus } from "../../../../lib/talent-effects";
import { buildPath } from "../../../../lib/buildLink";
import BuildTools from "../../../talents/BuildTools";
import TalentTrees from "../../../talents/TalentTrees";
import { useBuildHistory, useUndoKeys } from "../../../talents/useBuildHistory";
import StatPanel from "./StatPanel";

// True if the two builds are not identical
function differs(a: Ranks, b: Ranks) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if ((a[k] ?? 0) !== (b[k] ?? 0)) return true;
  }
  return false;
}

export default function TalentPlanner({
  characterId,
  ownerId,
  level,
  data,
  slot,
  isActive,
  applied,
  otherApplied,
  initialPlan,
  incoming,
  visible,
  savedStats,
  hasStats,
  onApplied,
  onStats,
}: {
  characterId: string;
  ownerId: string | null;
  level: number;
  data: ClassData;
  slot: 1 | 2;
  isActive: boolean; // is this the spec the character is playing right now?
  applied: Ranks; // this spec's applied build
  otherApplied: Ranks; // the other spec's applied build
  initialPlan: Ranks;
  incoming?: Ranks; // a shared build to open in Plan mode
  visible: boolean; // the tab on screen
  savedStats: Record<string, number>; // belong to the active spec
  hasStats: boolean;
  onApplied: (ranks: Ranks) => void;
  onStats: (stats: Record<string, number>) => void;
}) {
  const router = useRouter();
  const [isOwner, setIsOwner] = useState(false);
  const [mode, setMode] = useState<"live" | "plan">(incoming ? "plan" : "live");

  // Pending points aren't saved until Apply. Applied points are permanent, like in the game.
  const live = useBuildHistory(applied);
  const pending = live.ranks;

  // Plan: a sandbox. With no saved plan, it starts as a copy of the applied build.
  const [savedPlan, setSavedPlan] = useState<Ranks>(initialPlan);
  const ownPlan = Object.keys(initialPlan).length > 0 ? initialPlan : applied;
  const planned = useBuildHistory(incoming ?? ownPlan, incoming ? ownPlan : undefined);
  const plan = planned.ranks;
  const setPlan = planned.set;
  const [removing, setRemoving] = useState(false);

  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: userData }) => {
      setIsOwner(!!ownerId && userData.user?.id === ownerId);
    });
  }, [ownerId]);

  const isPlan = mode === "plan";
  const ranks = isPlan ? plan : pending;
  const hist = isPlan ? planned : live;
  const budget = isPlan ? MAX_POINTS : pointsForLevel(level);
  const locked: Ranks = isPlan ? {} : applied;
  const canEdit = isPlan || isOwner;
  const spent = totalPoints(data, ranks);
  const left = budget - spent;
  const liveDirty = differs(applied, pending);
  const planDirty = differs(savedPlan, plan);
  const changes = data.trees.flatMap((tree) =>
    tree.talents
      .map((t) => ({ t, from: applied[keyOf(tree, t)] ?? 0, to: pending[keyOf(tree, t)] ?? 0 }))
      .filter((c) => c.from !== c.to)
      .map((c) => `${c.t.name} ${c.from} → ${c.to}`)
  );
  useUndoKeys(visible && canEdit, hist.undo, hist.redo);
  const hasSavedPlan = Object.keys(savedPlan).length > 0;

  // Your saved stats include the talents of the ACTIVE spec's applied build.
  // The stats shown are those numbers, changed by the difference to the build on screen.
  const referenceApplied = isActive ? applied : otherApplied;
  const referenceBonus = useMemo(
    () => buildBonus(data, referenceApplied),
    [data, referenceApplied]
  );
  const shownBonus = useMemo(() => buildBonus(data, ranks), [data, ranks]);
  const shownStats = adjustStats(savedStats, referenceBonus, shownBonus);

  function switchMode(next: "live" | "plan") {
    setMode(next);
    setMessage("");
  }

  // Rows to write for talents whose rank differs from `before`
  function changedRows(after: Ranks, before: Ranks) {
    const rows: {
      character_id: string;
      slot: number;
      tree: string;
      talent: string;
      rank: number;
    }[] = [];
    for (const tree of data.trees) {
      for (const talent of tree.talents) {
        const key = keyOf(tree, talent);
        const rank = after[key] ?? 0;
        if (rank > 0 && rank !== (before[key] ?? 0)) {
          rows.push({
            character_id: characterId,
            slot,
            tree: tree.name,
            talent: talent.name,
            rank,
          });
        }
      }
    }
    return rows;
  }

  // Keep the saved stats matching the applied talents. Returns an error message, or null.
  async function saveStats(next: Record<string, number>) {
    const rows = Object.keys(next)
      .filter((k) => next[k] !== savedStats[k])
      .map((k) => ({ character_id: characterId, stat: k, value: next[k] }));
    if (rows.length === 0) return null;

    const { error } = await supabase
      .from("character_stats")
      .upsert(rows, { onConflict: "character_id,stat" });
    return error ? error.message : null;
  }

  async function handleApply() {
    setSaving(true);
    setMessage("");

    const rows = changedRows(pending, applied);
    if (rows.length > 0) {
      const { error } = await supabase
        .from("character_talents")
        .upsert(rows, { onConflict: "character_id,slot,tree,talent" });
      if (error) {
        setMessage(error.message);
        setSaving(false);
        return;
      }
    }

    // Stats belong to the active spec, so only its changes move them
    let note = "";
    if (hasStats && isActive) {
      const next = adjustStats(savedStats, referenceBonus, buildBonus(data, pending));
      const problem = await saveStats(next);
      if (problem) note = `Talents applied, but your stats couldn't be updated: ${problem}`;
      else onStats(next);
    }

    onApplied(pending);
    live.reset(pending); // applied points are permanent, so there is nothing to undo
    setSaving(false);
    if (note) setMessage(note);
    router.refresh();
  }

  async function handleRespec() {
    if (!confirm("Reset every talent in this build? This clears all its applied points.")) return;

    setSaving(true);
    const { error } = await supabase
      .from("character_talents")
      .delete()
      .eq("character_id", characterId)
      .eq("slot", slot);

    if (error) {
      setMessage(error.message);
      setSaving(false);
      return;
    }

    let note = "";
    if (hasStats && isActive) {
      const next = adjustStats(savedStats, referenceBonus, buildBonus(data, {}));
      const problem = await saveStats(next);
      if (problem) note = `Talents reset, but your stats couldn't be updated: ${problem}`;
      else onStats(next);
    }

    onApplied({});
    live.reset({});
    setSaving(false);
    setMessage(note);
    router.refresh();
  }

  async function handleSavePlan() {
    setSaving(true);
    setMessage("");

    const rows = changedRows(plan, savedPlan);
    if (rows.length > 0) {
      const { error } = await supabase
        .from("character_talent_plans")
        .upsert(rows, { onConflict: "character_id,slot,tree,talent" });
      if (error) {
        setMessage(error.message);
        setSaving(false);
        return;
      }
    }

    // Remove talents that were in the saved plan but aren't any more
    for (const tree of data.trees) {
      for (const talent of tree.talents) {
        const key = keyOf(tree, talent);
        if ((savedPlan[key] ?? 0) > 0 && (plan[key] ?? 0) === 0) {
          const { error } = await supabase
            .from("character_talent_plans")
            .delete()
            .eq("character_id", characterId)
            .eq("slot", slot)
            .eq("tree", tree.name)
            .eq("talent", talent.name);
          if (error) {
            setMessage(error.message);
            setSaving(false);
            return;
          }
        }
      }
    }

    setSavedPlan(plan);
    setSaving(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-neutral-900 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex overflow-hidden rounded border border-neutral-700 text-sm">
              <button
                type="button"
                onClick={() => switchMode("live")}
                className={`px-4 py-1.5 ${
                  !isPlan ? "bg-blue-600 text-white" : "bg-neutral-800 text-gray-300"
                }`}
              >
                Live build
              </button>
              <button
                type="button"
                onClick={() => switchMode("plan")}
                className={`px-4 py-1.5 ${
                  isPlan ? "bg-blue-600 text-white" : "bg-neutral-800 text-gray-300"
                }`}
              >
                Plan
              </button>
            </div>
            <span className="text-sm text-gray-400">
              {isPlan ? "Plan" : `Level ${level}`} · {budget} talent points
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-amber-100">Unspent Talents</span>
            <span className="rounded border border-amber-800 bg-neutral-950 px-5 py-1 text-2xl font-bold">
              {Math.max(0, left)}
            </span>
          </div>
        </div>

        {isPlan && (
          <p className="mt-2 rounded bg-blue-950 px-3 py-2 text-sm text-blue-200">
            Plan mode: try any build with all {MAX_POINTS} points. Nothing here changes the
            character&apos;s real talents.
          </p>
        )}

        {isPlan && incoming && (
          <p className="mt-2 rounded bg-neutral-900 px-3 py-2 text-sm text-gray-300">
            This is the shared build, not saved yet.{" "}
            {isOwner ? "Save plan keeps it here in place of your old plan, and Undo goes back." : "Only the owner can save a plan."}
          </p>
        )}

        {!isActive && (
          <p className="mt-2 rounded bg-neutral-900 px-3 py-2 text-sm text-gray-300">
            This isn&apos;t the active spec. The stats show what you&apos;d have if you
            switched to it, and applying talents here doesn&apos;t change your saved stats.
          </p>
        )}

        {!isPlan && left < 0 && (
          <p className="mt-2 text-sm text-yellow-500">
            This build has {spent} points, but a level {level} character has {budget}. Some may be
            left over from before a respec: they go the next time the character syncs.
          </p>
        )}

        <BuildTools history={hist} canEdit={canEdit} removing={removing} onRemoving={setRemoving} path={buildPath(data, ranks)} />

        <TalentTrees
          data={data}
          ranks={ranks}
          locked={locked}
          left={left}
          canEdit={canEdit}
          removing={removing}
          idPrefix={String(slot)}
          onChange={(next) => {
            setMessage("");
            hist.set(next);
          }}
          onRefused={setMessage}
        />

        {!isPlan && isOwner && changes.length > 0 && (
          <p className="mt-3 rounded bg-neutral-900 px-3 py-2 text-sm text-gray-300">
            <span className="font-bold text-amber-100">Apply will change:</span> {changes.join(", ")}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {isPlan ? (
            <>
              {isOwner && (
                <button
                  onClick={handleSavePlan}
                  disabled={!planDirty || saving}
                  className="rounded border border-amber-700 bg-neutral-800 px-8 py-2 text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {saving ? "Saving..." : "Save plan"}
                </button>
              )}
              <button
                onClick={() => {
                  setPlan({ ...applied });
                  setMessage("");
                }}
                className="rounded bg-neutral-700 px-4 py-2 text-white"
              >
                Start from applied build
              </button>
              <button
                onClick={() => {
                  setPlan({});
                  setMessage("");
                }}
                className="rounded bg-neutral-700 px-4 py-2 text-white"
              >
                Clear plan
              </button>
              {planDirty && hasSavedPlan && (
                <button
                  onClick={() => {
                    setPlan(savedPlan);
                    setMessage("");
                  }}
                  className="rounded bg-neutral-700 px-4 py-2 text-white"
                >
                  Revert to saved plan
                </button>
              )}
            </>
          ) : isOwner ? (
            <>
              <button
                onClick={handleApply}
                disabled={!liveDirty || saving}
                className="rounded border border-amber-700 bg-neutral-800 px-8 py-2 text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving ? "Saving..." : "Apply Changes"}
              </button>
              {liveDirty && (
                <button
                  onClick={() => {
                    live.set(applied);
                    setMessage("");
                  }}
                  className="rounded bg-neutral-700 px-4 py-2 text-white"
                >
                  Discard changes
                </button>
              )}
              <button
                onClick={handleRespec}
                disabled={saving}
                className="rounded bg-red-800 px-4 py-2 text-white disabled:opacity-40"
              >
                Respec
              </button>
            </>
          ) : (
            <p className="text-sm text-gray-400">
              You&apos;re viewing this character&apos;s talents. Switch to Plan to try builds.
            </p>
          )}
        </div>

        <p className="mt-2 text-center text-xs text-gray-500">
          {isPlan
            ? isOwner
              ? "Left-click adds a point, right-click or Shift-click removes one. Save plan keeps it so friends can see it in Plan mode."
              : "Left-click adds a point, right-click or Shift-click removes one. Only the owner can save a plan, so your changes disappear when you leave."
            : isOwner
            ? isActive
              ? "Left-click adds a point. Right-click or Shift-click removes one. Applied points are permanent, like in the game, and Apply Changes also updates your saved stats."
              : "Left-click adds a point. Right-click or Shift-click removes one. Applied points are permanent, like in the game."
            : ""}
        </p>

        {message && <p className="mt-3 text-center text-sm text-red-400">{message}</p>}
      </div>

        <div className="w-full xl:sticky xl:top-4 xl:w-[430px] xl:shrink-0">
        <StatPanel
          shown={shownStats}
          saved={savedStats}
          estimated={shownBonus.estimated}
          hasStats={hasStats}
          characterId={characterId}
          isPlan={isPlan}
        />
      </div>

    </div>
  );
}