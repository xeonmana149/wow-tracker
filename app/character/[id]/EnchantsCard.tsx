"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { enchantScore, type EnchantOption, type EnchantRow, type EnchantView } from "../../../lib/enchantTypes";
import type { ListEntry } from "../../../lib/shoppingLists";
import { ItemIcon, Money } from "../../auction/ui";
import { LIST_NAME } from "../../../lib/bisSlots";
import { useListKind } from "../../ListToggle";
import AddList from "../../plans/AddList";

const BADGE = {
  missing: ["Missing", "bg-red-500/20 text-red-200"],
  weaker: ["Could be better", "bg-amber-500/20 text-amber-200"],
  good: ["Good", "bg-emerald-500/15 text-emerald-200"],
  best: ["Best", "bg-emerald-500/25 text-emerald-100"],
} as const;

const entry = (o: EnchantOption): ListEntry | null => (o.by === "enchanter" ? (o.recipe ? { kind: "recipe", id: o.recipe, n: 1 } : null) : o.by === "item" && o.item ? { kind: "item", id: o.item, n: 1 } : null);

// The enchants on what a character wears against the best for the spec
// (/api/enchants, lib/enchants.ts)
export default function EnchantsCard({ characterId, characterName }: { characterId: string; characterName: string }) {
  const list = useListKind();
  const [spec, setSpec] = useState<string | null>(null);
  const [view, setView] = useState<EnchantView | null>(null);
  const [failed, setFailed] = useState(false);
  const [skip, setSkip] = useState(true); // leave out items about to be replaced
  useEffect(() => {
    let live = true;
    fetch(`/api/enchants?${new URLSearchParams({ character: characterId, list, ...(spec ? { spec } : {}) })}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: EnchantView) => { if (live) { setView(v); setFailed(false); } })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [characterId, spec, list]);

  if (!view) return <section id="enchants" className="rounded bg-neutral-800 p-4"><h2 className="font-bold">Enchants</h2><p className="mt-2 text-sm text-gray-400">{failed ? "Couldn't load enchants right now." : "Checking enchants..."}</p></section>;
  if (!view.rows.length) return null;

  const score = enchantScore(view.rows);
  const todo = view.rows.filter((r) => !r.optional && (r.status === "missing" || r.status === "weaker"));
  const leaving = todo.filter((r) => r.replacing).length;
  const buying = todo.filter((r) => !(skip && r.replacing));
  const items = buying.flatMap((r) => entry(r.best) ?? []);
  const merged = [...new Map(items.map((e) => [`${e.kind}${e.id}`, { ...e, n: items.filter((x) => x.kind === e.kind && x.id === e.id).length }])).values()];
  const total = buying.reduce((n, r) => n + (entry(r.best) ? (r.best.cost ?? 0) : 0), 0);
  const unpriced = buying.filter((r) => entry(r.best) && r.best.cost === null).length;
  const rewards = buying.filter((r) => r.best.by === "reward").length;

  return (
    <section id="enchants" className="@container rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-bold">Enchants</h2>
        <span className="flex items-center gap-2 text-xs text-gray-300">
          <span className="h-2 w-28 overflow-hidden rounded-full bg-neutral-900"><span className="block h-full rounded-full bg-green-500" style={{ width: `${score.of ? (score.done / score.of) * 100 : 0}%` }} /></span>
          <span className="tabular-nums"><b className={score.done === score.of ? "text-green-400" : "text-white"}>{score.done}</b>/{score.of} good or best</span>
        </span>
        {view.specs.length > 1 && (
          <label className="ml-auto text-xs text-gray-400">
            Best for{" "}
            <select value={view.spec} onChange={(e) => setSpec(e.target.value)} className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1 text-gray-100">
              {view.specs.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-400">What {characterName} has on now, against what the top 100 {view.spec} raiders use.</p>

      <ul className="mt-3">{view.rows.map((r) => <Slot key={r.slot} r={r} priced={view.priced} />)}</ul>

      {todo.length > 0 && (
        <div className="mt-3 rounded border border-neutral-700 bg-neutral-900/60 p-3 text-sm">
          <p className="flex flex-wrap items-center gap-1.5">
            {buying.length === 0 ? "Every slot left to do is on an item you plan to replace." : <>
              <b>{buying.length}</b> to do{total > 0 && <>, about <Money c={total} /> in materials</>}
              {unpriced > 0 && <span className="text-amber-300">plus {unpriced} without a full price</span>}
              {rewards > 0 && <span className="text-gray-400">and {rewards} from quests or reputation</span>}
            </>}
          </p>
          {leaving > 0 && (
            <label className="mt-2 flex items-center gap-2 text-gray-300">
              <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} className="h-4 w-4 accent-amber-500" />
              Leave out {leaving} {leaving === 1 ? "item" : "items"} the {LIST_NAME[list]} list will replace
            </label>
          )}
          <div className="mt-2"><AddList key={`${skip}${view.spec}`} name={`${characterName} enchants`.slice(0, 40)} items={merged} label="Make a shopping list" /></div>
        </div>
      )}
      <p className="mt-3 text-[11px] text-gray-500">
        &ldquo;Best&rdquo; is what those raiders use most on Hyjal Summit, or a stronger version that at least a tenth of them use. It isn&apos;t a damage simulation. Warcraft Logs Forever, {view.fetched}; effects are Wowhead&apos;s. Prices are for materials only, so an enchanter may want a tip. Slots most raiders leave bare aren&apos;t counted.
      </p>
    </section>
  );
}

function Slot({ r, priced }: { r: EnchantRow; priced: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, look] = r.optional && r.status === "missing" ? ["Optional", "bg-neutral-700 text-gray-300"] : BADGE[r.status];
  const done = r.status === "best";
  return (
    <li className="border-t border-neutral-700/70 py-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid w-full grid-cols-[4.5rem_minmax(0,1fr)_auto] items-start gap-x-3 text-left text-sm">
        <span className="pt-0.5 text-xs text-gray-400">{r.slot}</span>
        <span className="min-w-0">
          <span className="block truncate text-gray-300">{r.item.name}</span>
          <span className="block text-xs text-gray-400">
            {r.now ? <>Now <span className="text-gray-200">{r.now.label}</span></> : "No enchant"}
            {!done && <> → <span className="font-semibold text-emerald-300">{r.best.label}</span></>}
          </span>
          {r.replacing && !done && <span className="block text-xs text-amber-300">Being replaced by {r.replacing}</span>}
        </span>
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${look}`}>{text}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-3 @lg:pl-[5.25rem]">
          <Option o={r.best} r={r} title="Best" priced={priced} />
          {r.others.map((o) => <Option key={`${o.id}${o.name}`} o={o} r={r} title={o.stronger ? "Stronger, but rare" : r.best.cost !== null && o.cost !== null && o.cost < r.best.cost ? "Cheaper" : "Also used"} priced={priced} />)}
        </div>
      )}
    </li>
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
