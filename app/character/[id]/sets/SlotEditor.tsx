"use client";

import { useEffect, useState } from "react";
import type { EnchantOption } from "../../../../lib/enchantTypes";
import { FOCUS, MAX_ALTS, PERCENT, type GearSet, type SetSlot, type SetsView, type SlotPick } from "../../../../lib/gearSets";
import { ItemIcon, Money } from "../../../auction/ui";
import { findItems, NOT_OUT, useSources } from "./useSets";

export type Suggest = { list: string; id: number; name: string; color: string | null; icon: string | null };
const input = "rounded border border-neutral-600 bg-neutral-950 px-2 py-1 text-sm";
const small = "rounded border border-neutral-600 px-2 py-1 text-xs hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-50";

// Everything that can be changed about one slot of a set
export default function SlotEditor({ slot, s, set, view, spec, suggest, onChange, onRemove }: {
  slot: string; s: SetSlot; set: GearSet; view: SetsView; spec: string | null; suggest: Suggest[]; onChange: (s: SetSlot) => void; onRemove: () => void;
}) {
  const [tab, setTab] = useState<"item" | "enchant" | "more">(s.id ? (s.ench ? "more" : "enchant") : "item");
  const [note, setNote] = useState(s.note);
  // Another item means the marks set by hand no longer hold
  const pick = (id: number) => {
    onChange({ ...s, id, alts: s.alts.filter((a) => a !== id), have: null, done: false });
    setTab("enchant");
  };
  const name = (id: number) => view.items[id]?.name ?? `Item ${id}`;
  return (
    <div className="border-t border-neutral-800 p-3">
      <div role="tablist" aria-label={`Change ${slot}`} className="flex flex-wrap gap-1">
        {([["item", s.id ? "Change item" : "Choose item"], ["enchant", "Enchant"], ["more", "Details"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={(k !== "item" && !s.id) || (s.lock && k !== "more")} onClick={() => setTab(k)} className={`tab-btn px-3 py-1 text-xs disabled:opacity-40 ${tab === k ? "tab-btn-active" : ""}`}>{l}</button>
        ))}
        {s.lock && <span className="self-center text-xs text-amber-200">🔒 Locked. Unlock it under Details to change it.</span>}
      </div>
      <div className="mt-3">
        {tab === "item" && !s.lock && <ItemPicker slot={slot} current={s.id} set={set} view={view} suggest={suggest} onPick={pick} />}
        {tab === "enchant" && !s.lock && s.id && <EnchantPicker slot={slot} item={s.id} now={s.ench} view={view} spec={spec} onPick={(ench) => onChange({ ...s, ench, done: false })} />}
        {(tab === "more" || s.lock) && s.id && (
          <div className="flex flex-col gap-3 text-sm">
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-gray-300">Do you have it?</span>
              <select value={s.have === null ? "" : s.have ? "yes" : "no"} onChange={(e) => onChange({ ...s, have: e.target.value === "" ? null : e.target.value === "yes" })} className={input}>
                <option value="">Work it out from my syncs</option>
                <option value="yes">Yes, I have it</option>
                <option value="no">No, it&apos;s gone</option>
              </select>
            </label>
            {s.ench && <label className="flex items-center gap-2"><input type="checkbox" checked={s.done} onChange={(e) => onChange({ ...s, done: e.target.checked })} className="accent-green-600" /> The enchant is on it</label>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={s.lock} onChange={(e) => onChange({ ...s, lock: e.target.checked })} className="accent-amber-500" /> Lock this slot, so it can&apos;t be changed by accident</label>
            <label className="block">
              <span className="text-gray-300">Note</span>
              <textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== s.note && onChange({ ...s, note: note.trim() })} placeholder="Where to farm it, who has the recipe…" className={`mt-1 w-full ${input}`} />
            </label>
            <Alternatives slot={slot} s={s} set={set} view={view} name={name} onChange={onChange} />
            <button type="button" onClick={onRemove} disabled={s.lock} className="self-start text-xs text-red-300 hover:underline disabled:opacity-40">Take {slot} out of this set</button>
          </div>
        )}
      </div>
      {!s.id && <button type="button" onClick={onRemove} className="mt-3 text-xs text-red-300 hover:underline">Take {slot} out of this set</button>}
    </div>
  );
}

function Alternatives({ slot, s, set, view, name, onChange }: { slot: string; s: SetSlot; set: GearSet; view: SetsView; name: (id: number) => string; onChange: (s: SetSlot) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <p className="text-gray-300">Items that would do as well</p>
      {s.alts.map((a) => (
        <p key={a} className="mt-1 flex items-center gap-2">
          <ItemIcon src={view.items[a]?.icon ?? null} size={20} />
          <span className="min-w-0 truncate" style={{ color: view.items[a]?.color }}>{name(a)}</span>
          <button type="button" aria-label={`Remove ${name(a)}`} disabled={s.lock} onClick={() => onChange({ ...s, alts: s.alts.filter((x) => x !== a) })} className="text-gray-400 hover:text-red-300">✕</button>
        </p>
      ))}
      {!s.lock && s.alts.length < MAX_ALTS && <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className={`mt-1 ${small}`}>{adding ? "Done" : "Add another"}</button>}
      {adding && <div className="mt-2"><ItemPicker slot={slot} current={s.id} set={set} view={view} suggest={[]} onPick={(id) => { if (id !== s.id) onChange({ ...s, alts: [...new Set([...s.alts, id])] }); setAdding(false); }} /></div>}
    </div>
  );
}

const value = (k: string, n: number) => `+${n}${PERCENT.has(k) ? "%" : ""}`;

function ItemPicker({ slot, current, set, view, suggest, onPick }: { slot: string; current: number | null; set: GearSet; view: SetsView; suggest: Suggest[]; onPick: (id: number) => void }) {
  const lead = set.focus[0]?.k ?? "";
  const [f, setF] = useState({ q: "", stat: "", quality: "", usable: true, ah: false, mine: false, page: 1 });
  const [got, setGot] = useState<{ items: SlotPick[]; total: number; pages: number } | null | "error">(null);
  const change = (x: Partial<typeof f>) => setF({ ...f, page: 1, ...x });
  const { cls, level, faction } = view.character;
  const own = Object.entries(view.have).filter(([, h]) => h.how !== "other").map(([id]) => id).join(",");
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      findItems({ slot, q: f.q.trim(), stat: f.stat, quality: f.quality, page: f.page, ...(f.usable ? { cls, level } : {}), ah: f.ah ? (faction ?? "any") : null, ...(f.mine ? { only: own.split(",").map(Number) } : {}) }, ctrl.signal)
        .then(setGot)
        .catch(() => { if (!ctrl.signal.aborted) setGot("error"); });
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [slot, f, cls, level, faction, own]);
  const from = useSources(got && got !== "error" ? got.items.map((i) => i.id) : [], faction);
  const stats = [...new Set([...set.focus.map((x) => x.k), ...Object.keys(FOCUS)])];
  return (
    <div>
      {suggest.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {suggest.map((x) => (
            <li key={x.list}>
              <button type="button" disabled={x.id === current} onClick={() => onPick(x.id)} className="flex items-center gap-2 rounded border border-neutral-700 bg-neutral-900/70 px-2 py-1 text-left text-xs hover:border-amber-500/60 disabled:opacity-50">
                <ItemIcon src={x.icon} size={20} />
                <span><span className="text-gray-400">{x.list}: </span><b style={{ color: x.color ?? undefined }}>{x.name}</b></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input value={f.q} onChange={(e) => change({ q: e.target.value })} placeholder={`Search ${slot.toLowerCase()} items`} aria-label={`Search ${slot} items`} className={`min-w-40 flex-1 ${input}`} />
        <select aria-label="Sort by a stat" value={f.stat} onChange={(e) => change({ stat: e.target.value })} className={input}>
          <option value="">Highest item level</option>
          {stats.map((k) => <option key={k} value={k}>Most {(FOCUS[k] ?? k).toLowerCase()}</option>)}
        </select>
        <select aria-label="Quality" value={f.quality} onChange={(e) => change({ quality: e.target.value })} className={input}>
          <option value="">Any quality</option><option value="epic">Epic</option><option value="rare">Rare</option><option value="uncommon">Uncommon</option><option value="common">Common</option>
        </select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-300">
        {lead && f.stat !== lead && <button type="button" onClick={() => change({ stat: lead })} className="text-amber-300 hover:underline">Most {(FOCUS[lead] ?? lead).toLowerCase()} first</button>}
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.usable} onChange={(e) => change({ usable: e.target.checked })} className="accent-amber-500" /> Can wear now</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.ah} onChange={(e) => change({ ah: e.target.checked })} className="accent-amber-500" /> On the auction house</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.mine} onChange={(e) => change({ mine: e.target.checked })} className="accent-amber-500" /> Already mine</label>
      </div>
      {got === null ? <p className="mt-2 text-xs text-gray-500">Loading…</p> : got === "error" ? <p className="mt-2 text-xs text-red-300">Couldn&apos;t search just now. Try again in a minute.</p> : (
        <>
          <ul className="mt-2 max-h-80 divide-y divide-neutral-800 overflow-y-auto rounded border border-neutral-800">
            {got.items.length === 0 && <li className="p-2 text-xs text-gray-500">Nothing matches.</li>}
            {got.items.map((i) => {
              const show = (f.stat ? [f.stat] : set.focus.map((x) => x.k)).filter((k) => i.gives[k]).slice(0, 3);
              const h = view.have[i.id];
              return (
                <li key={i.id}>
                  <button type="button" data-wowhead={`item=${i.id}&domain=forever`} disabled={i.id === current} onClick={() => onPick(i.id)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-neutral-800/60 disabled:opacity-50">
                    <ItemIcon src={i.icon} size={24} />
                    <span className="min-w-0 flex-1">
                      <b className="block truncate" style={{ color: i.color }}>{i.name}</b>
                      <span className="block text-xs text-gray-500">{[i.type, i.level ? `item level ${i.level}` : "", i.req > 1 ? `needs ${i.req}` : ""].filter(Boolean).join(" · ")}</span>
                      {from[i.id] && <span className={`block truncate text-xs ${from[i.id] === NOT_OUT ? "text-yellow-300/80" : "text-gray-400"}`}>{from[i.id]}</span>}
                    </span>
                    <span className="shrink-0 text-right text-xs text-gray-300">
                      {show.map((k) => <span key={k} className="block">{value(k, i.gives[k])} {(FOCUS[k] ?? k).toLowerCase()}</span>)}
                      {h && h.how !== "other" && <span className="block text-green-400">✓ Yours</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {got.pages > 1 && (
            <p className="mt-2 flex items-center gap-3 text-xs text-gray-400">
              <button type="button" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })} className={small}>Back</button>
              Page {f.page} of {got.pages}
              <button type="button" disabled={f.page >= got.pages} onClick={() => setF({ ...f, page: f.page + 1 })} className={small}>More</button>
            </p>
          )}
        </>
      )}
    </div>
  );
}

function EnchantPicker({ slot, item, now, view, spec, onPick }: { slot: string; item: number; now: number | null; view: SetsView; spec: string | null; onPick: (id: number | null) => void }) {
  const [all, setAll] = useState<EnchantOption[] | null | "error">(null);
  const [q, setQ] = useState("");
  const { faction, cls } = view.character;
  useEffect(() => {
    let alive = true;
    fetch(`/api/gear-sets/enchants?${new URLSearchParams({ slot, item: String(item), cls, ...(faction ? { faction } : {}), ...(spec ? { spec } : {}) })}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => alive && setAll(j.enchants), () => alive && setAll("error"));
    return () => { alive = false; };
  }, [slot, item, faction, cls, spec]);
  if (all === null) return <p className="text-xs text-gray-500">Loading enchants…</p>;
  if (all === "error") return <p className="text-xs text-red-300">Couldn&apos;t load enchants just now.</p>;
  if (!all.length) return <p className="text-xs text-gray-400">No enchant can go on this item.</p>;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((e) => words.every((w) => `${e.name} ${e.label} ${e.text}`.toLowerCase().includes(w)));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search enchants" aria-label="Search enchants" className={`min-w-40 flex-1 ${input}`} />
        {now && <button type="button" onClick={() => onPick(null)} className={small}>No enchant</button>}
      </div>
      <ul className="mt-2 max-h-80 divide-y divide-neutral-800 overflow-y-auto rounded border border-neutral-800">
        {shown.length === 0 && <li className="p-2 text-xs text-gray-500">Nothing matches.</li>}
        {shown.map((e) => (
          <li key={e.id}>
            <button type="button" aria-pressed={e.id === now} onClick={() => onPick(e.id)} className={`flex w-full items-center gap-3 px-2 py-1.5 text-left text-sm hover:bg-neutral-800/60 ${e.id === now ? "bg-amber-900/30" : ""}`}>
              <span className="min-w-0 flex-1">
                <b className="block text-[#1eff00]">{e.id === now ? "✓ " : ""}{e.label}</b>
                <span className="block text-xs text-gray-400">{e.name}{e.makers.length ? ` · ${e.makers.join(", ")} can make it` : ""}{e.from ? ` · ${e.from}` : ""}</span>
              </span>
              <span className="shrink-0 text-right text-xs text-gray-300">{e.cost !== null ? <Money c={e.cost} /> : "No price"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
