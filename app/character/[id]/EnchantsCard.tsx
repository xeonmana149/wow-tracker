"use client";

import { useState } from "react";
import { enchantScore, type EnchantOption, type EnchantRow } from "../../../lib/enchantTypes";
import type { ListEntry } from "../../../lib/shoppingLists";
import { Money } from "../../auction/ui";
import { LIST_NAME } from "../../../lib/bisSlots";
import { useListKind } from "../../ListToggle";
import AddList from "../../plans/AddList";
import { EnchantOptions, useEnchants } from "./enchantData";

const BADGE = {
  missing: ["Missing", "bg-red-500/20 text-red-200"],
  weaker: ["Could be better", "bg-amber-500/20 text-amber-200"],
  good: ["Good", "bg-emerald-500/15 text-emerald-200"],
  best: ["Best", "bg-emerald-500/25 text-emerald-100"],
} as const;

const entry = (o: EnchantOption): ListEntry | null => (o.by === "enchanter" ? (o.recipe ? { kind: "recipe", id: o.recipe, n: 1 } : null) : o.by === "item" && o.item ? { kind: "item", id: o.item, n: 1 } : null);

// The enchants on what a character wears against the best for the spec
// (/api/enchants, lib/enchants.ts). `brief`: above the gear lists, whose
// items each show their own enchant, so the slots here start folded away.
export default function EnchantsCard({ characterName, brief = false }: { characterName: string; brief?: boolean }) {
  const list = useListKind();
  const e = useEnchants();
  const [skip, setSkip] = useState(true); // leave out items about to be replaced
  if (!e) return null;
  const { view, failed, setSpec } = e;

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

  const slots = <ul className="mt-3">{view.rows.map((r) => <Slot key={r.slot} r={r} priced={view.priced} />)}</ul>;

  const fine = (
    <p className="mt-3 text-[11px] text-gray-500">
      &ldquo;Best&rdquo; is what those raiders use most on Hyjal Summit, or a stronger version that at least a tenth of them use. It isn&apos;t a damage simulation. Warcraft Logs Forever, {view.fetched}; effects are Wowhead&apos;s. Prices are for materials only, so an enchanter may want a tip. Slots most raiders leave bare aren&apos;t counted.
    </p>
  );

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
      <p className="mt-1 text-xs text-gray-400">
        {brief ? <>Every item below shows the best enchant for it, going by the top 100 {view.spec} raiders. The count is for what {characterName} has on now.</> : <>What {characterName} has on now, against what the top 100 {view.spec} raiders use.</>}
      </p>

      {brief ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-amber-300 hover:underline">What {characterName} is wearing now, slot by slot</summary>
          {slots}
          {fine}
        </details>
      ) : slots}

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
      {!brief && fine}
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
        <div className="mt-2 @lg:pl-[5.25rem]">
          <EnchantOptions r={r} priced={priced} />
        </div>
      )}
    </li>
  );
}
