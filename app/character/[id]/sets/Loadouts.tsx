"use client";

import { useMemo, useState, type ReactNode } from "react";
import { bySlots, MAX_SETS, NEW_SLOT, progressOf, type GearSet, type Preset, type SetsView } from "../../../../lib/gearSets";
import { LIST_NAME, type ListKind } from "../../../../lib/bisSlots";
import type { TrackedList } from "../../../../lib/trackedLists";
import Builds from "./Builds";
import Everything from "./Everything";
import SetForm, { type Draft } from "./SetForm";
import SetPage from "./SetPage";
import { bestFor, newSetId, openSet, useOpenSet, useSets } from "./useSets";

export type ListsByKind = Record<ListKind, TrackedList | null>;

async function startSlots(p: Preset | null, view: SetsView, lists: ListsByKind): Promise<GearSet["slots"]> {
  const out: GearSet["slots"] = {};
  if (!p) return out;
  if (p.from === "worn") for (const [slot, w] of Object.entries(view.worn)) out[slot] = { ...NEW_SLOT, id: w.item.id, ench: w.ench?.id ?? null };
  else if (p.from) for (const [slot, id] of bySlots(lists[p.from]?.items ?? [])) out[slot] = { ...NEW_SLOT, id };
  else {
    const best = await Promise.all(p.slots.map((s) => (p.fill ? bestFor(s, p.focus[0], view).catch(() => null) : null)));
    p.slots.forEach((slot, i) => { out[slot] = { ...NEW_SLOT, id: best[i], ench: p.ench?.[slot] ?? null }; });
  }
  return out;
}

// Gear sets, above the character's lists (`children`), which are one of the
// choices. Which one is open is in the address.
export default function Loadouts({ characterId, spec, lists, children }: { characterId: string; spec: string | null; lists: ListsByKind; children: ReactNode }) {
  const { view, error, saving, put, drop, putBuild, dropBuild } = useSets(characterId);
  const open = useOpenSet();
  const [form, setForm] = useState<{ start?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = view?.sets.find((s) => s.id === open);
  const all = open === "all";
  const builds = open === "builds";
  const go = (id: string) => { setForm(null); openSet(id); };

  async function create(d: Draft, preset: Preset | null) {
    if (!view) return;
    setBusy(true);
    const slots = await startSlots(preset, view, lists);
    const t = Math.floor(Date.now() / 1000);
    const made: GearSet = { id: newSetId(), ...d, slots, talents: null, eats: [], pin: false, made: t, changed: t };
    void put(made);
    setBusy(false);
    go(made.id);
  }
  const progress = useMemo(() => new Map(view?.sets.map((s) => [s.id, progressOf(s, view.have)])), [view]);
  const pill = (on: boolean) => `tab-btn shrink-0 ${on ? "tab-btn-active" : ""}`;
  const mine = view?.mine ?? false;
  const showBar = !!view && (mine || view.sets.length > 0 || view.builds.length > 0);

  return (
    <div className="mt-4 space-y-4">
      {showBar && (
        <section aria-label="Gear sets" className="rounded bg-neutral-800 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-1 text-sm font-bold uppercase tracking-wide">Gear sets</h2>
            <button type="button" aria-pressed={!form && !set && !all && !builds} className={pill(!form && !set && !all && !builds)} onClick={() => go("")}>{LIST_NAME.prebis} &amp; {LIST_NAME.bis}</button>
            {view.sets.map((s) => (
              <button key={s.id} type="button" aria-pressed={!form && set === s} className={pill(!form && set === s)} onClick={() => go(s.id)}>
                <span aria-hidden>{s.icon}</span> <span className="inline-block max-w-40 truncate align-bottom">{s.name}</span> <span className="text-xs opacity-75">{progress.get(s.id)?.pct ?? 0}%</span>
              </button>
            ))}
            {view.sets.length > 0 && <button type="button" aria-pressed={!form && all} className={pill(!form && all)} onClick={() => go("all")}>Everything missing</button>}
            {(mine || view.builds.length > 0) && <button type="button" aria-pressed={!form && builds} className={pill(!form && builds)} onClick={() => go("builds")}>Talent builds</button>}
            {mine && (
              <span className="ml-auto flex items-center gap-2">
                {saving && <span role="status" className="text-xs text-gray-400">Saving…</span>}
                <button type="button" className="tab-btn" disabled={view.sets.length >= MAX_SETS || !Object.keys(view.worn).length} onClick={() => setForm({ start: "worn" })}>Import gear</button>
                <button type="button" disabled={view.sets.length >= MAX_SETS} onClick={() => setForm({})} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-50">+ New set</button>
              </span>
            )}
          </div>
          {mine && view.sets.length === 0 && !form && <p className="mt-2 text-sm text-gray-400">Plan an outfit for anything: fishing, mining, AoE farming, a raid. Each set keeps its own items and enchants, and ticks them off as you get them.</p>}
        </section>
      )}
      {error && <p role="alert" className="rounded bg-neutral-800 p-3 text-sm text-red-300">{error}</p>}
      {form && view ? (
        <SetForm key={form.start ?? "new"} start={form.start} has={{ prebis: !!lists.prebis, bis: !!lists.bis }} busy={busy} onSave={create} onCancel={() => setForm(null)} />
      ) : set && view ? (
        <SetPage key={set.id} set={set} view={view} spec={spec} lists={lists} saving={saving} put={put} drop={(id) => { void drop(id); go(""); }} putBuild={putBuild} go={go} />
      ) : all && view ? (
        <Everything view={view} lists={lists} go={go} />
      ) : builds && view ? (
        <Builds view={view} saving={saving} putBuild={putBuild} dropBuild={dropBuild} go={go} />
      ) : open && !view && !error ? (
        <div className="h-64 animate-pulse rounded bg-neutral-800" aria-label="Loading the gear set" />
      ) : open && view && !all && !builds ? (
        <p className="rounded bg-neutral-800 p-3 text-sm text-gray-300">That gear set isn&apos;t here any more. It may have been deleted.</p>
      ) : null}
      {/* Stays on the page while hidden, so edits to a list aren't lost */}
      <div hidden={!!form || !!set || all || builds || (!!open && !view && !error)}>{children}</div>
    </div>
  );
}
