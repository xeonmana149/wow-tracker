"use client";

import { useState } from "react";
import { FOCUS, ICONS, PERCENT, PRESETS, type Focus, type GearSet, type Preset } from "../../../../lib/gearSets";

const field = "w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm";
export type Draft = Pick<GearSet, "name" | "icon" | "about" | "focus">;

// A set's name, picture, description and the stats it's for. A new one starts
// from a preset, `start` is the one already chosen.
export default function SetForm({ set, start, has, busy, onSave, onCancel }: {
  set?: GearSet; start?: string; has: { prebis: boolean; bis: boolean }; busy: boolean; onSave: (d: Draft, preset: Preset | null) => void; onCancel: () => void;
}) {
  const first = PRESETS.find((p) => p.key === start) ?? null;
  const [preset, setPreset] = useState<Preset | null>(first);
  const [d, setD] = useState<Draft>(set ? { name: set.name, icon: set.icon, about: set.about, focus: set.focus } : { name: first?.name === "What I'm wearing" ? "My gear" : (first?.name ?? ""), icon: first?.icon ?? ICONS[0], about: "", focus: (first?.focus ?? []).map((k) => ({ k, want: null })) });
  const list = PRESETS.filter((p) => (p.from === "prebis" ? has.prebis : p.from === "bis" ? has.bis : true));
  function pick(p: Preset) {
    // A name they typed stays
    const own = d.name && !PRESETS.some((x) => x.name === d.name) && d.name !== "My gear";
    setPreset(p);
    setD({ ...d, name: own ? d.name : p.key === "worn" ? "My gear" : p.key === "blank" ? "" : p.name, icon: p.icon, focus: p.focus.map((k) => ({ k, want: null })) });
  }
  const setFocus = (focus: Focus[]) => setD({ ...d, focus });
  if (!set && !preset)
    return (
      <section className="rounded bg-neutral-800 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">What&apos;s the set for?</h2>
          <button type="button" onClick={onCancel} className="text-sm text-gray-400 hover:text-white">Cancel</button>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => pick(p)} className="flex h-full w-full items-start gap-3 rounded border border-neutral-700 bg-neutral-900/70 p-3 text-left hover:border-amber-500/60">
                <span aria-hidden className="text-xl leading-none">{p.icon}</span>
                <span className="min-w-0">
                  <b className="block text-sm text-amber-200">{p.name}</b>
                  <span className="block text-xs text-gray-400">{p.about}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <section className="rounded bg-neutral-800 p-4">
    <form onSubmit={(e) => { e.preventDefault(); if (d.name.trim()) onSave({ ...d, name: d.name.trim(), about: d.about.trim() }, preset); }}>
      <h2 className="text-lg font-bold">{set ? "Edit set" : "New set"}</h2>
      {!set && preset && <p className="mt-1 text-sm text-gray-400">{preset.about} <button type="button" onClick={() => setPreset(null)} className="text-amber-300 hover:underline">Start from something else</button></p>}
      <label className="mt-3 block text-sm">
        <span className="text-gray-300">Name</span>
        <input autoFocus required maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Zul'Farrak pulls" className={`mt-1 ${field}`} />
      </label>
      <fieldset className="mt-3">
        <legend className="text-sm text-gray-300">Icon</legend>
        <div className="mt-1 flex flex-wrap gap-1">
          {ICONS.map((i) => (
            <button key={i} type="button" aria-label={`Icon ${i}`} aria-pressed={d.icon === i} onClick={() => setD({ ...d, icon: i })} className={`h-9 w-9 rounded border text-lg ${d.icon === i ? "border-amber-400 bg-amber-900/40" : "border-neutral-700 bg-neutral-900/70"}`}>{i}</button>
          ))}
        </div>
      </fieldset>
      <label className="mt-3 block text-sm">
        <span className="text-gray-300">Description (optional)</span>
        <textarea maxLength={600} rows={3} value={d.about} onChange={(e) => setD({ ...d, about: e.target.value })} placeholder="What you use it for, how you pull, what to bring…" className={`mt-1 ${field}`} />
      </label>
      <fieldset className="mt-3">
        <legend className="text-sm text-gray-300">Stats that matter most</legend>
        <p className="text-xs text-gray-500">They show first in the totals. Add a target if you&apos;re aiming for a number.</p>
        <ul className="mt-2 flex flex-col gap-1">
          {d.focus.map((f) => (
            <li key={f.k} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1">{FOCUS[f.k] ?? f.k}</span>
              <input type="number" min={0} step="any" aria-label={`Target for ${FOCUS[f.k] ?? f.k}`} value={f.want ?? ""} onChange={(e) => setFocus(d.focus.map((x) => (x.k === f.k ? { ...x, want: Number(e.target.value) || null } : x)))} placeholder="Target" className="w-24 rounded border border-neutral-600 bg-neutral-950 px-2 py-1 text-sm" />
              <span className="w-3 text-gray-500">{PERCENT.has(f.k) ? "%" : ""}</span>
              <button type="button" aria-label={`Remove ${FOCUS[f.k] ?? f.k}`} onClick={() => setFocus(d.focus.filter((x) => x.k !== f.k))} className="px-1 text-gray-400 hover:text-red-300">✕</button>
            </li>
          ))}
        </ul>
        {d.focus.length < 12 && (
          <select aria-label="Add a stat" value="" onChange={(e) => e.target.value && setFocus([...d.focus, { k: e.target.value, want: null }])} className="mt-2 rounded border border-neutral-600 bg-neutral-950 px-2 py-1 text-sm">
            <option value="">Add a stat…</option>
            {Object.entries(FOCUS).filter(([k]) => !d.focus.some((f) => f.k === k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        )}
      </fieldset>
      <div className="mt-4 flex gap-3">
        <button type="submit" disabled={busy || !d.name.trim()} className="rounded bg-blue-600 px-4 py-1.5 text-white disabled:opacity-50">{busy ? "Setting it up…" : set ? "Save" : "Create set"}</button>
        <button type="button" onClick={onCancel} className="text-sm text-gray-400 hover:text-white">Cancel</button>
      </div>
    </form>
    </section>
  );
}
