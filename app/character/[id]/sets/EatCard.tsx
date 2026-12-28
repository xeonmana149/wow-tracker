"use client";
// The flasks, elixirs, food and oils that go with a gear set
import Link from "next/link";
import { FOCUS, PERCENT, type GearSet, type SetsView } from "../../../../lib/gearSets";
import { EAT_GROUPS, EATS, eatsOf, MAX_EATS, withEat, type Eat } from "../../../../lib/setConsumables";
import { itemHref } from "../../../auction/ui";

const RES = /^(Arcane|Fire|Frost|Nature|Shadow) Resistance$/;
export function gives(e: Eat): string {
  const keys = Object.entries(e.add);
  const all = keys.filter(([k]) => RES.test(k)).length === 5;
  const shown = all ? keys.filter(([k]) => !RES.test(k)) : keys;
  const text = shown.map(([k, v]) => `${v > 0 ? "+" : "−"}${Math.abs(v)}${PERCENT.has(k) ? "%" : ""} ${k === "buffArmor" ? "Armor" : (FOCUS[k] ?? k)}`);
  return (all ? [`+${keys.find(([k]) => RES.test(k))![1]} to all resistances`, ...text] : text).join(", ");
}

export default function EatCard({ set, view, put }: { set: GearSet; view: SetsView; put: (s: GearSet) => Promise<void> }) {
  const chosen = eatsOf(set.eats);
  if (!view.mine && !chosen.length) return null;
  const level = view.character.level;
  const twice = chosen.some((a, i) => chosen.some((b, j) => j > i && a.group === "Elixir" && b.group === "Elixir" && Object.keys(a.add).some((k) => k in b.add)));
  const zone = chosen.filter((e) => /While in /.test(e.use));
  return (
    <section aria-label="Consumables" className="rounded bg-neutral-800 p-4">
      <h2 className="font-bold">Consumables</h2>
      {chosen.length ? (
        <ul className="mt-2 space-y-1.5 text-sm">
          {EAT_GROUPS.flatMap(([g]) => chosen.filter((e) => e.group === g)).map((e) => (
            <li key={e.id} className="flex items-start gap-2">
              <span className="min-w-0 flex-1"><Link href={itemHref(e.id)} data-wowhead={`item=${e.id}&domain=forever`} className="font-semibold hover:underline">{e.name}</Link><span className="block text-xs text-gray-400">{gives(e)}</span></span>
              {view.mine && <button type="button" aria-label={`Remove ${e.name}`} onClick={() => put({ ...set, eats: set.eats.filter((x) => x !== e.id) })} className="shrink-0 px-1 text-xs text-gray-400 hover:text-red-300">Remove</button>}
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-sm text-gray-400">None yet. Add some to count them in Full build.</p>}
      {twice && <p className="mt-2 text-xs text-gray-400">Where two elixirs raise the same stat, only the stronger one is counted.</p>}
      {zone.length > 0 && <p className="mt-2 text-xs text-gray-400">{zone.map((e) => e.name).join(" and ")}: the extra bonus inside raids isn&apos;t counted.</p>}
      {view.mine && set.eats.length < MAX_EATS && (
        <select aria-label="Add a consumable" value="" onChange={(ev) => { const id = Number(ev.target.value); if (id) void put({ ...set, eats: withEat(set.eats, id) }); }} className="mt-3 w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm">
          <option value="">+ Add a consumable</option>
          {EAT_GROUPS.map(([g, label]) => (
            <optgroup key={g} label={label}>
              {EATS.filter((e) => e.group === g && e.level <= level && !set.eats.includes(e.id)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => <option key={e.id} value={e.id}>{e.name}: {gives(e)}</option>)}
            </optgroup>
          ))}
        </select>
      )}
    </section>
  );
}
