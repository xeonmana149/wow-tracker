"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { bySlots, NEW_SLOT, type SetsView } from "../../../../lib/gearSets";
import { LIST_NAME } from "../../../../lib/bisSlots";
import type { GoalAction } from "../../../../lib/goalTypes";
import { iconUrlForFileId, wowIconUrl } from "../../../../lib/icons";
import AddToList from "../../../auction/AddToList";
import { ItemIcon, itemHref, Money } from "../../../auction/ui";
import GoalNext, { plannerHref } from "../../../GoalNext";
import type { ListsByKind } from "./Loadouts";
import { EnchantHelp } from "./SetPage";
import { cheapest, needsOf, noWay, useActions, useSources, type Need } from "./useSets";

type Look = { name: string; color?: string; icon: string | null };
type Want = { key: string; kind: Need["kind"]; id: number; slot: string; sets: Need["set"][]; cost: number | null };
const OTHER = ["Enchants", "Auction house", "Crafting", "Vendors", "Quests and other", "No known way yet"];
const placeOf = (w: Want, a: GoalAction | undefined, from: string | undefined) => (from ? "Quests and other" : w.kind === "enchant" ? "Enchants" : a?.at ? a.at.place : a?.buy ? "Auction house" : a?.craft ? "Crafting" : a?.vendor ? "Vendors" : "No known way yet");

// Everything the sets (and the Pre-BiS and BiS lists) still need, together,
// by where it comes from
export default function Everything({ view, lists, go }: { view: SetsView; lists: ListsByKind; go: (id: string) => void }) {
  const sources = useMemo(() => [
    ...view.sets.map((s) => ({ id: s.id, name: s.name, slots: s.slots, on: true })),
    ...(["prebis", "bis"] as const).flatMap((k) => {
      const l = lists[k];
      return l ? [{ id: k as string, name: `${LIST_NAME[k]}${l.suggested ? " (guide)" : ""}`, slots: Object.fromEntries([...bySlots(l.items)].map(([slot, id]) => [slot, { ...NEW_SLOT, id }])), on: !l.suggested && k === "prebis" }] : [];
    }),
  ], [view.sets, lists]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [sort, setSort] = useState<"place" | "cheap" | "shared">("place");
  const isOn = (s: { id: string; on: boolean }) => s.on !== flipped.includes(s.id);
  const key = sources.filter(isOn).map((s) => s.id).join(",");

  const needs = useMemo(() => { const on = new Set(key.split(",")); return sources.filter((s) => on.has(s.id)).flatMap((s) => needsOf(s, view.have)); }, [sources, key, view.have]);
  const actions = useActions(needs.filter((n) => n.kind === "item").map((n) => n.id), view.character.faction, view.character.name);
  const from = useSources(actions ? needs.filter((n) => n.kind === "item" && noWay(actions[n.id])).map((n) => n.id) : [], view.character.faction);
  const looks = useMemo(() => {
    const m = new Map<number, Look>();
    for (const l of [lists.prebis, lists.bis]) for (const i of l?.items ?? []) m.set(i.id, { name: i.name, color: i.color ?? undefined, icon: iconUrlForFileId(i.icon) ?? (i.iconName ? wowIconUrl(i.iconName) : null) });
    for (const i of Object.values(view.items)) m.set(i.id, { name: i.name, color: i.color, icon: i.icon });
    return m;
  }, [lists, view.items]);

  const wants = useMemo(() => {
    const m = new Map<string, Want>();
    for (const n of needs) {
      // The same enchant on two slots is two enchants
      const k = n.kind === "enchant" ? `e${n.slot}|${n.id}|${n.set.id}` : `i${n.id}`;
      const w = m.get(k) ?? { key: k, kind: n.kind, id: n.id, slot: n.slot, sets: [], cost: n.kind === "enchant" ? (view.enchants[`${n.slot}|${n.id}`]?.option.cost ?? null) : cheapest(actions?.[n.id]) };
      if (!w.sets.some((s) => s.id === n.set.id)) w.sets.push(n.set);
      m.set(k, w);
    }
    return [...m.values()];
  }, [needs, actions, view.enchants]);

  const groups = new Map<string, Want[]>();
  for (const w of wants) {
    const g = sort === "place" ? placeOf(w, actions?.[w.id], w.kind === "item" ? from[w.id] : undefined) : "";
    groups.set(g, [...(groups.get(g) ?? []), w]);
  }
  const price = (w: Want) => w.cost ?? Infinity;
  for (const g of groups.values()) g.sort((a, b) => (sort === "cheap" ? 0 : b.sets.length - a.sets.length) || (price(a) === price(b) ? 0 : price(a) - price(b)));
  const order = [...groups].sort(([a, x], [b, y]) => OTHER.indexOf(a) - OTHER.indexOf(b) || y.length - x.length);
  const best = sort === "place" ? order.find(([g]) => !OTHER.includes(g)) : undefined;
  const total = wants.reduce((t, w) => t + (w.cost ?? 0), 0);
  const setsIn = (l: Want[]) => new Set(l.flatMap((w) => w.sets.map((s) => s.id))).size;
  const things = (l: Want[]) => { const e = l.filter((w) => w.kind === "enchant").length; const i = l.length - e; return [i ? `${i} item${i === 1 ? "" : "s"}` : "", e ? `${e} enchant${e === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and "); };

  return (
    <section className="rounded bg-neutral-800 p-4">
      <h2 className="text-xl font-bold">Everything missing</h2>
      <p className="mt-1 text-sm text-gray-300">{wants.length ? <>{things(wants)} across {setsIn(wants)} {setsIn(wants) === 1 ? "list" : "lists"}.{actions && total > 0 ? <> What can be bought comes to about <Money c={total} />.</> : null}</> : key ? "Nothing is missing from these." : "Choose at least one set below."}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Count these">
        {sources.map((s) => <button key={s.id} type="button" aria-pressed={isOn(s)} onClick={() => setFlipped(flipped.includes(s.id) ? flipped.filter((x) => x !== s.id) : [...flipped, s.id])} className={`tab-btn ${isOn(s) ? "tab-btn-active" : ""}`}>{isOn(s) ? "✓ " : ""}{s.name}</button>)}
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="ml-auto rounded border border-neutral-600 bg-neutral-950 px-2 py-1 text-sm">
          <option value="place">By place</option><option value="cheap">Cheapest first</option><option value="shared">In the most sets first</option>
        </select>
      </div>
      {!actions && needs.length > 0 ? <div className="mt-4 h-40 animate-pulse rounded bg-neutral-900/70" aria-label="Loading" /> : (
        <>
          {best && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded border border-amber-500/40 bg-neutral-900/70 p-3">
              <p className="min-w-0 flex-1 text-sm"><b className="text-amber-200">Go here next: {best[0]}</b><span className="block text-xs text-gray-300">{things(best[1])} you need, for {[...new Set(best[1].flatMap((w) => w.sets.map((s) => s.name)))].join(", ")}</span></p>
              <Link href={plannerHref(best[0])} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white">Plan a run</Link>
            </div>
          )}
          {order.map(([g, list]) => (
            <div key={g} className="mt-4">
              {g && <h3 className="text-sm font-bold text-amber-200">{g} <span className="font-normal text-gray-400">{list.length}</span></h3>}
              <ul className="mt-1 flex flex-col gap-1">
                {list.map((w) => {
                  const o = w.kind === "enchant" ? view.enchants[`${w.slot}|${w.id}`]?.option : undefined;
                  const look: Look = w.kind === "enchant" ? { name: `${w.slot}: ${o?.label ?? "Enchant"}`, color: "#1eff00", icon: null } : (looks.get(w.id) ?? { name: `Item ${w.id}`, icon: null });
                  const a = actions?.[w.id];
                  return (
                    <li key={w.key} className="rounded border border-neutral-700/60 bg-neutral-900/70 p-2">
                      <div className="flex items-start gap-3">
                        {w.kind === "item" && <ItemIcon src={look.icon} size={32} />}
                        <div className="min-w-0 flex-1">
                          {w.kind === "item" ? <Link href={itemHref(w.id)} data-wowhead={`item=${w.id}&domain=forever`} className="block truncate font-semibold hover:underline" style={{ color: look.color }}>{look.name}</Link> : <b className="block" style={{ color: look.color }}>{look.name}</b>}
                          <p className="flex flex-wrap gap-x-1.5 text-xs text-gray-400">For {w.sets.map((s, i) => <button key={s.id} type="button" onClick={() => go(s.id === "prebis" || s.id === "bis" ? "" : s.id)} className="text-amber-300 hover:underline">{s.name}{i < w.sets.length - 1 ? "," : ""}</button>)}</p>
                          {w.kind === "item" && a && <div className="mt-1">{from[w.id] ? <p className="text-xs text-gray-300">{from[w.id]}</p> : <GoalNext action={a} buy />}</div>}
                        </div>
                        <div className="shrink-0 text-right text-xs text-gray-300">
                          {w.cost !== null && <p className="mb-1"><Money c={w.cost} /></p>}
                          {w.kind === "item" && a?.buy ? <AddToList kind="item" id={w.id} label="Add to list" /> : o?.recipe && o.mats.length ? <AddToList kind="recipe" id={o.recipe} label="Add materials" /> : o?.item ? <AddToList kind="item" id={o.item} label="Add to list" /> : null}
                        </div>
                      </div>
                      {o && <EnchantHelp option={o} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
