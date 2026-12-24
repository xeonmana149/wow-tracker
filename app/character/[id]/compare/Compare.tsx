"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { GEAR_SLOTS } from "../../../../lib/bisSlots";
import { compare, enchantOn, swapped, totalsOf, type Diff, type Enchanted, type EnchantMode, type Worn } from "../../../../lib/gearCompare";
import type { GearItem } from "../../../../lib/gearItem";
import { gearScore, qualityOf, type ScoredItem } from "../../../../lib/gearScore";
import type { GearTotals } from "../../../../lib/gearTotals";
import { baseMiss, bossLevel, hitPenalty } from "../../../../lib/hitRules";
import { ItemIcon, Money } from "../../../auction/ui";

export type SwapCost =
  | { how: "have" }
  | { how: "auction" | "craft" | "vendor"; copper: number; who: string | null }
  | { how: "tokens" | "place"; text: string }
  | { how: "unknown" };

const panel = "rounded-lg border border-neutral-700 bg-neutral-900/80 p-4";
const round = (n: number) => Math.round(n * 10) / 10;

// GearScore of a set, or null when an item's level isn't known
function scoreOf(w: Worn, cls: string, levels: Record<number, number>) {
  const on = GEAR_SLOTS.flatMap((slot) => (w[slot] ? [{ slot, item: w[slot]! }] : []));
  const items = on.flatMap(({ slot, item }): ScoredItem[] => {
    const [quality, level] = [qualityOf(item.color), levels[item.id]];
    return quality !== undefined && level ? [{ slot, quality, level, twoHand: item.twoHand }] : [];
  });
  return items.length === on.length ? gearScore(items, cls) : null;
}

// How often a special attack misses a boss three levels up
function bossMiss(t: GearTotals, w: Worn, boss: { level: number; otherHit: number }) {
  const bonus = (key: string) => t.bonuses.find((b) => b.key === key)?.value ?? 0;
  const type = w["Main Hand"]?.weapon?.skill;
  const skill = boss.level * 5 + (type ? bonus(`skill${type}`) : 0);
  const target = bossLevel(boss.level) * 5;
  const hit = Math.max(0, boss.otherHit + bonus("hit") - hitPenalty(skill, target));
  return round(Math.max(0, baseMiss(skill, target) - hit));
}

export default function Compare({ choices, a, b, from, to, costs, missing, startKeep, boss, enchants, startMode, cls, levels }: {
  choices: { key: string; label: string }[];
  a: string;
  b: string;
  from: Worn;
  to: Worn;
  costs: Record<number, SwapCost>;
  missing: string[];
  startKeep: string[];
  boss: { level: number; otherHit: number } | null;
  enchants: Record<string, Enchanted>; // "slot|item id"
  startMode: EnchantMode;
  cls: string;
  levels: Record<number, number>; // item levels by id
}) {
  const router = useRouter();
  const path = usePathname();
  const [loading, go] = useTransition();
  const [keep, setKeep] = useState<ReadonlySet<string>>(() => new Set(startKeep));
  const [mode, setMode] = useState<EnchantMode>(startMode);
  const label = (k: string) => choices.find((c) => c.key === k)?.label ?? k;

  const result = useMemo(() => swapped(from, to, keep), [from, to, keep]);
  const [ta, tb] = useMemo(() => {
    const on = (w: Worn) => GEAR_SLOTS.flatMap((s) => { const e = enchants[`${s}|${w[s]?.id}`]; return enchantOn(e, mode, e?.now !== undefined) ?? []; });
    return [totalsOf(from, on(from)), totalsOf(result, on(result))];
  }, [from, result, enchants, mode]);
  const [ga, gb] = useMemo(() => [from, result].map((w) => scoreOf(w, cls, levels)), [from, result, cls, levels]);
  const d = useMemo(() => compare(ta, tb), [ta, tb]);
  const changed = GEAR_SLOTS.filter((s) => to[s] && to[s]!.id !== from[s]?.id);
  const using = changed.filter((s) => result[s]?.id === to[s]!.id);

  const url = (na: string, nb: string, k: ReadonlySet<string>, e = mode) => `${path}?${new URLSearchParams({ a: na, b: nb, ...(k.size ? { keep: [...k].join(",") } : {}), ...(e !== "now" ? { enchants: e } : {}) })}`;
  const choose = (na: string, nb: string) => go(() => router.push(url(na, nb, new Set())));
  function toggle(slots: readonly string[], useNew: boolean) {
    const next = new Set(keep);
    for (const s of slots) if (useNew) next.delete(s); else next.add(s);
    setKeep(next);
    window.history.replaceState(null, "", url(a, b, next)); // the address stays shareable
  }

  // What the swaps cost, each item once
  const buying = [...new Map(using.map((s) => [to[s]!.id, costs[to[s]!.id]])).values()];
  const gold = buying.reduce((n, c) => n + (c && "copper" in c ? c.copper : 0), 0);
  const unpriced = buying.filter((c) => !c || (!("copper" in c) && c.how !== "have")).length;

  const select = (value: string, other: string, on: (v: string) => void, text: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-gray-400">
      {text}
      <select value={value} disabled={loading} onChange={(e) => on(e.target.value)} className="w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm text-gray-100 sm:w-72">
        {choices.map((c) => <option key={c.key} value={c.key} disabled={c.key === other}>{c.label}</option>)}
      </select>
    </label>
  );

  return (
    <div className={loading ? "opacity-60" : ""}>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {select(a, b, (v) => choose(v, b), "From")}
        {select(b, a, (v) => choose(a, v), "To")}
        <button type="button" disabled={loading} onClick={() => choose(b, a)} className="tab-btn disabled:opacity-50">Swap sides</button>
        <label className="flex flex-col gap-1 text-xs text-gray-400">
          Enchants
          <select value={mode} onChange={(e) => { const v = e.target.value as EnchantMode; setMode(v); window.history.replaceState(null, "", url(a, b, keep, v)); }} className="rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm text-gray-100">
            <option value="now">As worn, best on new items</option>
            <option value="best">Best on everything</option>
            <option value="none">Leave them out</option>
          </select>
        </label>
      </div>
      {missing.length > 0 && <p className="mt-3 text-sm text-amber-300">No stats found for {missing.join(", ")}, so {missing.length === 1 ? "it isn't" : "they aren't"} counted.</p>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className={panel}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">Swaps</h2>
            <span className="text-sm text-gray-400">{using.length} of {changed.length} on</span>
            {changed.length > 0 && (
              <span className="ml-auto flex gap-2">
                <button type="button" className="tab-btn" onClick={() => toggle(changed, true)}>All</button>
                <button type="button" className="tab-btn" onClick={() => toggle(changed, false)}>None</button>
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-gray-400">{changed.length ? "Untick a slot to keep the old item and see what changes." : "Both sides have the same items."}</p>
          {(gold > 0 || unpriced > 0) && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
              {gold > 0 && <>About <Money c={gold} /> for these swaps</>}
              {unpriced > 0 && <span className="text-gray-400">{gold > 0 ? "plus " : ""}{unpriced} {unpriced === 1 ? "item" : "items"} without a gold price</span>}
            </p>
          )}
          <ul className="mt-3">
            {GEAR_SLOTS.filter((s) => from[s] || to[s]).map((s) => {
              const differs = changed.includes(s);
              const on = using.includes(s);
              const dropped = !result[s] && (from[s] || to[s]);
              return (
                <li key={s} className="border-t border-neutral-800 py-2">
                  <label className={`flex items-start gap-3 ${differs ? "cursor-pointer" : ""}`}>
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-amber-500" checked={differs ? !keep.has(s) : false} disabled={!differs} onChange={(e) => toggle([s], e.target.checked)} aria-label={`Swap ${s}`} />
                    <span className="grid min-w-0 flex-1 gap-1 sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                      <span className="text-xs text-gray-400 sm:pt-1">{s}</span>
                      <Item item={from[s]} dim={on || !!dropped} />
                      {differs ? <span className="min-w-0"><Item item={to[s]} dim={!on} /><Cost c={costs[to[s]!.id]} /></span> : <span className="text-xs text-gray-500 sm:pt-1">{to[s] ? "Same" : "Nothing chosen, keeps this"}</span>}
                    </span>
                  </label>
                  {dropped && <p className="ml-7 text-xs text-amber-300">Not counted: the main hand is a two-hander.</p>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={panel} aria-label="What changes">
          <h2 className="text-lg font-bold">What changes</h2>
          <p className="mt-1 text-xs text-gray-400">{label(a)} → {using.length === changed.length ? label(b) : `with ${using.length} ${using.length === 1 ? "swap" : "swaps"}`}</p>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-gray-500">
              <tr><th className="font-normal">Stat</th><th className="text-right font-normal">Before</th><th className="text-right font-normal">After</th><th className="text-right font-normal">Change</th></tr>
            </thead>
            <tbody>
              {ga && gb && missing.length === 0 && (
                <>
                  <Row d={{ key: "gs", label: "GearScore", unit: "", from: ga.score, to: gb.score }} />
                  <Row d={{ key: "ilvl", label: "Average item level", unit: "", from: ga.level, to: gb.level }} />
                </>
              )}
              <WeaponRows from={from["Main Hand"]} to={result["Main Hand"]} />
              {[...d.bonuses, ...d.stats].map((x) => <Row key={x.key} d={x} />)}
              {boss && <Row d={{ key: "miss", label: "Specials that miss a raid boss", unit: "%", from: bossMiss(ta, from, boss), to: bossMiss(tb, result, boss) }} less />}
            </tbody>
          </table>
          <Lines title="Set bonuses lost" bad list={d.setsLost} />
          <Lines title="Set bonuses gained" list={d.setsGained} />
          <Lines title="Effects lost" bad list={d.effectsLost.map((e) => `${e.name}: ${e.text}`)} />
          <Lines title="Effects gained" list={d.effectsGained.map((e) => `${e.name}: ${e.text}`)} />
          <p className="mt-4 text-xs text-gray-500">
            These are the items&apos; own stats, from Wowhead&apos;s Forever data. {mode === "none" ? "Enchants and buffs aren't included" : "Enchants are the ones top raiders of this spec use; buffs aren't included"}, and it doesn&apos;t predict DPS. GearScore only counts item level, rarity and slot, so a higher one isn&apos;t always better for this spec.
            {boss && " The boss line also counts hit from talents and racials."}
          </p>
        </section>
      </div>
    </div>
  );
}

function Item({ item, dim }: { item?: GearItem; dim: boolean }) {
  if (!item) return <span className="text-sm text-gray-500">Empty</span>;
  return (
    <span className={`flex min-w-0 items-center gap-2 text-sm ${dim ? "opacity-70" : ""}`}>
      <ItemIcon src={item.icon} size={24} />
      <Link href={`/auction/item/${item.id}`} className="min-w-0 hover:underline" style={{ color: item.color }}>{item.name}</Link>
    </span>
  );
}

function Cost({ c }: { c?: SwapCost }) {
  if (!c || c.how === "unknown") return <span className="block pl-8 text-xs text-gray-500">Source unknown</span>;
  if (c.how === "have") return <span className="block pl-8 text-xs text-emerald-300">Already wearing it</span>;
  if (!("copper" in c)) return <span className="block pl-8 text-xs text-gray-400">{c.text}</span>;
  return (
    <span className="flex flex-wrap items-center gap-1 pl-8 text-xs text-gray-400">
      <Money c={c.copper} /> {c.how === "auction" ? "at auction" : c.how === "craft" ? `in materials, ${c.who} can craft it` : `from ${c.who}`}
    </span>
  );
}

function Row({ d, less }: { d: Diff; less?: boolean }) {
  const by = round(d.to - d.from);
  const good = less ? by < 0 : by > 0;
  return (
    <tr className="border-t border-neutral-800">
      <td className="py-1 pr-2 text-gray-300">{d.label}</td>
      <td className="py-1 text-right tabular-nums text-gray-400">{d.from}{d.unit}</td>
      <td className="py-1 text-right tabular-nums">{d.to}{d.unit}</td>
      <td className={`py-1 text-right font-semibold tabular-nums ${by === 0 ? "text-gray-500" : good ? "text-emerald-300" : "text-red-300"}`}>{by === 0 ? "same" : `${by > 0 ? "+" : "−"}${Math.abs(by)}${d.unit}`}</td>
    </tr>
  );
}

function WeaponRows({ from, to }: { from?: GearItem; to?: GearItem }) {
  if (!from?.weapon && !to?.weapon) return null;
  return (
    <>
      <Row d={{ key: "dps", label: "Main hand damage a second", unit: "", from: from?.weapon?.dps ?? 0, to: to?.weapon?.dps ?? 0 }} />
      <Row d={{ key: "top", label: "Main hand top hit", unit: "", from: from?.weapon?.max ?? 0, to: to?.weapon?.max ?? 0 }} />
    </>
  );
}

function Lines({ title, list, bad }: { title: string; list: string[]; bad?: boolean }) {
  if (!list.length) return null;
  return (
    <div className="mt-4 text-sm">
      <h3 className={`font-semibold ${bad ? "text-red-300" : "text-emerald-300"}`}>{title}</h3>
      <ul className="mt-1 space-y-1 text-gray-300">{list.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}
