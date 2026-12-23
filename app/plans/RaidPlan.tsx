"use client";

import { useState } from "react";
import { GROUPS, RAID_ROLES, suggested, type RaidRole } from "../../lib/consumables";
import type { Supply } from "../../lib/raidSupplies";
import { ItemLink, Money, Panel } from "../auction/ui";
import AddList from "./AddList";

const each = (s: Supply) => (s.craft !== null && s.makers.length && (s.buy === null || s.craft < s.buy) ? { c: s.craft, craft: true } : s.buy !== null ? { c: s.buy, craft: false } : null);
const NAMES = { Flask: "Flasks", Elixir: "Elixirs", Food: "Food", Weapon: "Weapon stones and oils", Potion: "Potions", Protection: "Protection and rescue", Bandage: "Bandages" };

export default function RaidPlan({ supplies }: { supplies: Supply[] }) {
  const [role, setRole] = useState<RaidRole>("melee");
  const [hours, setHours] = useState(3);
  // Picked items; null = the suggested number, which follows the hours
  const [picked, setPicked] = useState<Record<number, number | null>>({});
  const count = (s: Supply) => picked[s.id] ?? suggested(s, hours);
  const chosen = supplies.filter((s) => s.id in picked);
  const priced = chosen.map((s) => ({ s, e: each(s) }));
  const total = priced.reduce((n, { s, e }) => n + (e ? e.c * count(s) : 0), 0);
  const noPrice = priced.filter((x) => !x.e).length;

  return (
    <div className="mt-4 space-y-4">
      <Panel>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div role="group" aria-label="Your role" className="flex flex-wrap gap-2">
            {RAID_ROLES.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={role === k} onClick={() => { setRole(k); setPicked({}); }} className={`tab-btn ${role === k ? "tab-btn-active" : ""}`}>{label}</button>
            ))}
          </div>
          <label className="text-sm text-gray-300">
            Raid length{" "}
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="ml-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1">
              {[1, 2, 3, 4, 5].map((h) => <option key={h} value={h}>{h} hour{h === 1 ? "" : "s"}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2" aria-live="polite">
          <p className="text-sm">
            {chosen.length ? <>{chosen.length} picked, about <strong><Money c={total} /></strong>{noPrice > 0 && <span className="text-amber-300"> plus {noPrice} with no price</span>}</> : <span className="text-gray-400">Tick what you want to bring.</span>}
          </p>
          <AddList
            name="Raid consumables"
            items={priced.map(({ s, e }) => (e?.craft && s.recipe ? { kind: "recipe" as const, id: s.recipe, n: Math.ceil(count(s) / s.yields) } : { kind: "item" as const, id: s.id, n: count(s) }))}
          />
        </div>
      </Panel>
      {GROUPS.map((g) => {
        const l = supplies.filter((s) => s.group === g && s.roles.includes(role)).sort((a, b) => Number(!each(a)) - Number(!each(b)) || b.level - a.level || a.name.localeCompare(b.name));
        if (!l.length) return null;
        return (
          <Panel key={g}>
            <h2 className="text-lg font-bold">{NAMES[g]}</h2>
            <ul className="mt-1">
              {l.map((s) => {
                const e = each(s);
                const on = s.id in picked;
                return (
                  <li key={s.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-neutral-800 py-2">
                    <input
                      type="checkbox" checked={on} aria-label={`Bring ${s.name}`} className="mt-2 h-4 w-4 accent-amber-500"
                      onChange={() => setPicked((p) => { const n = { ...p }; if (on) delete n[s.id]; else n[s.id] = null; return n; })}
                    />
                    <div className="min-w-0 flex-1 basis-56">
                      <ItemLink row={s.item} size={24} />
                      <p className="text-xs text-gray-400">{s.use}</p>
                    </div>
                    <div className="w-44 text-sm">
                      {e ? <><Money c={e.c} /> <span className="text-xs text-gray-400">each</span></> : <span className="text-xs text-gray-500">None for sale</span>}
                      <p className="text-xs text-gray-400">
                        {e?.craft ? `${s.makers.slice(0, 2).join(" or ")} can make it` : s.makers.length ? `${s.makers[0]} can also make it` : s.listed ? "Only a few for sale" : ""}
                      </p>
                    </div>
                    {on && (
                      <input
                        type="number" min={1} max={200} value={count(s)} aria-label={`How many ${s.name}`}
                        onChange={(ev) => setPicked((p) => ({ ...p, [s.id]: Math.min(200, Math.max(1, Math.floor(Number(ev.target.value) || 1))) }))}
                        className="w-16 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        );
      })}
      <p className="text-xs text-gray-500">
        Sorted by what each effect helps with, not by which is best. Only one flask works at a time; the site doesn&apos;t know which elixirs work together. Buffs are counted by how long they last, so bring spares if you expect to die. Effects are from Wowhead. Things that can&apos;t be crafted aren&apos;t listed.
      </p>
    </div>
  );
}
