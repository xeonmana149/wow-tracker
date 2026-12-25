"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { EnchantOption, EnchantRow, EnchantView } from "../../../lib/enchantTypes";
import { ItemIcon, Money } from "../../auction/ui";
import { useListKind } from "../../ListToggle";

type Enchants = { view: EnchantView | null; failed: boolean; setSpec: (s: string) => void; refresh: () => void };
const Ctx = createContext<Enchants | null>(null);
export const useEnchants = () => useContext(Ctx);

// One answer from /api/enchants for everything on the page that shows
// enchants: the gear lists' items and the Enchants box
export function EnchantProvider({ characterId, on = true, children }: { characterId: string; on?: boolean; children: React.ReactNode }) {
  const list = useListKind();
  const [spec, setSpec] = useState<string | null>(null);
  const [view, setView] = useState<EnchantView | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0); // after the list is edited, past the cached answer
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetch(`/api/enchants?${new URLSearchParams({ character: characterId, list, ...(spec ? { spec } : {}), ...(asked ? { t: String(asked) } : {}) })}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: EnchantView) => { if (live) { setView(v); setFailed(false); } })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [characterId, spec, list, on, asked]);
  const refresh = useCallback(() => setAsked(Date.now()), []);
  const value = useMemo(() => (on ? { view, failed, setSpec, refresh } : null), [on, view, failed, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// The enchant for an item on a list, right under that item. Green like the
// game's own enchant line once it's on; opens to what it takes to make.
export function EnchantLine({ slot, itemId, have }: { slot: string; itemId: number; have: boolean }) {
  const view = useEnchants()?.view;
  const [open, setOpen] = useState(false);
  const r = view?.wanted.find((x) => x.slot === slot && x.item.id === itemId);
  if (!view || !r) return null;
  const done = have && (r.status === "best" || r.status === "good");
  const weaker = have && r.status === "weaker";
  const skip = r.optional && !done;
  const [mark, tone, chip] = done
    ? ["✓", "border-green-500/60 bg-green-950/40", r.status === "best" ? "Best" : "Good"]
    : skip ? ["◇", "border-neutral-700 bg-neutral-800/50", "Optional"]
    : have ? ["!", "border-red-500/60 bg-red-950/40", weaker ? "Could be better" : "Missing"]
    : ["✦", "border-amber-500/40 bg-amber-950/20", "When you wear it"];
  return (
    <div className={`border-l-4 ${tone}`}>
      <button type="button" aria-expanded={open} aria-label={`${slot} enchant`} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs">
        <span aria-hidden className={`w-3 shrink-0 text-center font-bold ${done ? "text-green-400" : skip ? "text-gray-500" : have ? "text-red-300" : "text-amber-300"}`}>{mark}</span>
        <span className="min-w-0 flex-1">
          <span className="text-gray-400">Enchant: </span>
          {done ? <b className="text-[#1eff00]">{r.now?.label}</b> : (
            <>
              {weaker && <span className="text-gray-300">{r.now?.label} → </span>}
              <b className={skip ? "text-gray-300" : "text-emerald-300"}>{r.best.label}</b>
            </>
          )}
        </span>
        <span className={`shrink-0 text-[11px] ${done ? "text-green-300" : skip || !have ? "text-gray-400" : "font-semibold text-red-200"}`}>{chip}</span>
        <span aria-hidden className="shrink-0 text-gray-500">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="p-2 pt-0"><EnchantOptions r={r} priced={view.priced} /></div>}
    </div>
  );
}

export function EnchantOptions({ r, priced }: { r: EnchantRow; priced: boolean }) {
  return (
    <div className="space-y-2">
      <Option o={r.best} r={r} title="Best" priced={priced} />
      {r.others.map((o) => <Option key={`${o.id}${o.name}`} o={o} r={r} title={o.stronger ? "Stronger, but rare" : r.best.cost !== null && o.cost !== null && o.cost < r.best.cost ? "Cheaper" : "Also used"} priced={priced} />)}
    </div>
  );
}

function Option({ o, r, title, priced }: { o: EnchantOption; r: EnchantRow; title: string; priced: boolean }) {
  return (
    <div className="rounded bg-neutral-900/70 p-2 text-sm">
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="text-xs text-gray-500">{title}</span>
        <a href={o.url} target="_blank" rel="noreferrer" className="font-semibold text-amber-200 hover:underline">{o.name}</a>
        {o.cost !== null && <span><Money c={o.cost} /></span>}
        <span className="text-xs text-gray-400">{r.pooled ? `${o.uses} raiders in this role use it` : `${o.uses} of ${r.sample} use it`}</span>
      </p>
      <p className="mt-0.5 text-xs text-gray-400">{o.text}</p>
      {o.by === "reward" ? <p className="mt-1 text-xs text-gray-300">{o.from}</p> : (
        <>
          {o.mats.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {o.mats.map((m) => <li key={m.id}><Link href={`/auction/item/${m.id}`} className="flex items-center gap-1 hover:underline" style={{ color: m.color }}><ItemIcon src={m.icon} size={16} />{m.n}× {m.name}</Link></li>)}
            </ul>
          )}
          {!priced ? <p className="mt-1 text-xs text-gray-400">No auction prices right now.</p> : o.short.length > 0 && <p className="mt-1 text-xs text-amber-300">Not enough for sale: {o.short.join(", ")}</p>}
          <p className="mt-1 text-xs text-gray-400">{o.makers.length ? <span className="text-emerald-300">{o.makers.join(", ")} can make it</span> : `None of your friends' characters know it${o.by === "enchanter" ? ", so ask an enchanter in trade chat" : ""}.`}</p>
        </>
      )}
    </div>
  );
}
