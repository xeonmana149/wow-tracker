"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { iconUrlForFileId, wowIconUrl } from "../../../lib/icons";
import { GEAR_SLOTS, SLOT_INVENTORY, sameKindSlots, type PrebuiltItem, type PrebuiltSet } from "../../../lib/bisSlots";

export type PreBisEntry = {
  id: string;
  item_id: number;
  slot: string | null;
  item: {
    name: string;
    quality_color: string | null;
    icon: number | null;
    icon_name: string | null;
  } | null;
};

export type EquippedItem = { slot: string; item_id: number | null };

type SearchItem = {
  id: number;
  name: string;
  quality_color: string | null;
  inventory_type: string | null;
  icon: number | null;
  icon_name: string | null;
  required_level: number | null;
};

const SELECT = "id, item_id, slot, items(name, quality_color, icon, icon_name)";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toEntry = (r: any): PreBisEntry => ({
  id: r.id,
  item_id: r.item_id,
  slot: r.slot,
  item: Array.isArray(r.items) ? r.items[0] ?? null : r.items ?? null,
});

// What this character's aiming to wear in each slot (character_prebis).
// Since 2026-12-08 the owner picks each slot here from the site's items,
// or fills the list from a pre-built set (lib/bis.ts, classicwowforever.com
// for now, more sources later); a slot's panel also suggests the chosen
// set's pick and alternatives for it. Each slot says whether the character
// already wears its item.
export default function PreBisCard({
  characterId,
  ownerId,
  items,
  sets = [],
  suggestedSetId = null,
  equipped = [],
}: {
  characterId: string;
  ownerId: string;
  items: PreBisEntry[];
  sets?: PrebuiltSet[];
  suggestedSetId?: string | null;
  equipped?: EquippedItem[];
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const isOwner = userId === ownerId;
  const [own, setOwn] = useState<PreBisEntry[]>(items);
  const [setId, setSetId] = useState(suggestedSetId ?? sets[0]?.id ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const set = sets.find((s) => s.id === setId) ?? null;

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);

  // Picks by slot; a second ring or trinket saved under the same slot goes
  // in the other one when it's free, anything else is listed underneath
  const { bySlot, loose } = useMemo(() => {
    const bySlot = new Map<string, PreBisEntry>();
    const loose: PreBisEntry[] = [];
    for (const e of own) {
      const target = e.slot ? sameKindSlots(e.slot).find((s) => s === e.slot && !bySlot.has(s)) ?? sameKindSlots(e.slot).find((s) => !bySlot.has(s)) : undefined;
      if (target && (GEAR_SLOTS as readonly string[]).includes(target)) bySlot.set(target, e);
      else loose.push(e);
    }
    return { bySlot, loose };
  }, [own]);

  const worn = (slot: string, itemId: number) => equipped.some((g) => g.item_id === itemId && sameKindSlots(slot).includes(g.slot));
  const picked = GEAR_SLOTS.filter((s) => bySlot.has(s));
  const wearing = picked.filter((s) => worn(s, bySlot.get(s)!.item_id)).length;

  async function reload() {
    const { data, error } = await supabase.from("character_prebis").select(SELECT).eq("character_id", characterId).order("created_at", { ascending: true });
    if (error) setMessage(error.message);
    else setOwn((data ?? []).map(toEntry));
  }

  // Puts items in slots: clears those slots first (and the same items
  // anywhere else, since an item can be on the list only once)
  async function put(rows: { slot: string; itemId: number }[]) {
    if (!userId || rows.length === 0) return;
    setBusy(true);
    setMessage("");
    try {
      const slots = rows.map((r) => r.slot);
      const ids = rows.map((r) => r.itemId);
      const replaced = own.filter((e) => [...bySlot.entries()].some(([s, x]) => x.id === e.id && slots.includes(s)) || ids.includes(e.item_id));
      if (replaced.length) {
        const { error } = await supabase.from("character_prebis").delete().in("id", replaced.map((e) => e.id));
        if (error) throw new Error(error.message);
      }
      // One row per item (the same ring in both ring slots counts once)
      const seen = new Set<number>();
      const insert = rows
        .filter((r) => !seen.has(r.itemId) && seen.add(r.itemId))
        .map((r) => ({ character_id: characterId, user_id: userId, item_id: r.itemId, slot: r.slot }));
      const { error } = await supabase.from("character_prebis").insert(insert);
      if (error) throw new Error(error.message);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    await reload();
    setBusy(false);
  }

  async function clearSlot(entry: PreBisEntry) {
    setBusy(true);
    const { error } = await supabase.from("character_prebis").delete().eq("id", entry.id);
    if (error) setMessage(error.message);
    await reload();
    setBusy(false);
  }

  async function applySet(mode: "fill" | "replace") {
    if (!set) return;
    if (mode === "replace" && picked.length && !window.confirm(`Replace all ${picked.length} of your picks with the ${set.name} set?`)) return;
    const rows = set.slots.filter((s) => mode === "replace" || !bySlot.has(s.slot)).map((s) => ({ slot: s.slot, itemId: s.pick.id }));
    if (mode === "replace") {
      // Slots the set leaves empty (an off hand for a two-hander) are cleared too
      const others = own.filter((e) => e.slot && !set.slots.some((s) => s.slot === e.slot) && (GEAR_SLOTS as readonly string[]).includes(e.slot));
      if (others.length) await supabase.from("character_prebis").delete().in("id", others.map((e) => e.id));
    }
    await put(rows);
  }

  const shownSlots = isOwner ? [...GEAR_SLOTS] : GEAR_SLOTS.filter((s) => bySlot.has(s));

  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">Pre-BiS</h2>
        {picked.length ? (
          <span className="text-xs text-gray-400">
            Wearing {wearing} of {picked.length}
          </span>
        ) : null}
      </div>

      {isOwner && sets.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-neutral-900/60 p-2 text-xs">
          <span className="text-gray-400">Pre-built set</span>
          <select
            value={setId ?? ""}
            onChange={(e) => setSetId(e.target.value)}
            className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
            aria-label="Pre-built set"
          >
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.source}
              </option>
            ))}
          </select>
          <button disabled={busy} onClick={() => applySet("fill")} className="rounded bg-blue-600 px-2 py-1 text-white disabled:opacity-50">
            Fill empty slots
          </button>
          <button disabled={busy} onClick={() => applySet("replace")} className="rounded bg-neutral-700 px-2 py-1 text-white disabled:opacity-50">
            Replace all
          </button>
          {set?.url ? (
            <a href={set.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
              View list
            </a>
          ) : null}
        </div>
      ) : null}

      <p className="mt-2 text-xs text-gray-500">
        {isOwner
          ? "Click a slot to search the site's items for it, or to pick from the set's suggestions."
          : "What this character's aiming to wear in each slot."}
      </p>

      {shownSlots.length === 0 && loose.length === 0 ? (
        <p className="mt-3 text-sm text-gray-400">No Pre-BiS chosen yet.</p>
      ) : (
        <ul className="mt-3 grid gap-1.5 md:grid-cols-2">
          {shownSlots.map((slot) => {
            const entry = bySlot.get(slot);
            const suggestion = set?.slots.find((s) => s.slot === slot);
            const isOpen = open === slot;
            return (
              <li key={slot} className={`rounded bg-neutral-900 ${isOpen ? "md:col-span-2" : ""}`}>
                <div
                  className={`flex items-center gap-2 p-1.5 ${isOwner ? "cursor-pointer hover:bg-neutral-800/60" : ""}`}
                  onClick={isOwner ? () => setOpen(isOpen ? null : slot) : undefined}
                >
                  <span className="w-16 shrink-0 text-[11px] text-gray-500">{slot}</span>
                  {entry ? <EntryLink entry={entry} /> : <span className="text-xs text-gray-600">{isOwner ? "Choose…" : "—"}</span>}
                  <span className="ml-auto shrink-0 text-[11px]">
                    {entry && worn(slot, entry.item_id) ? <span className="text-green-400">✓ Wearing</span> : null}
                  </span>
                  {entry && isOwner ? (
                    <button
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot(entry);
                      }}
                      className="shrink-0 px-1 text-[11px] text-red-400 hover:text-red-300"
                      title="Clear this slot"
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
                {isOpen ? (
                  <SlotPicker
                    slot={slot}
                    suggestion={suggestion ? [suggestion.pick, ...suggestion.alts] : []}
                    setName={set ? `${set.name} · ${set.source}` : null}
                    current={entry?.item_id ?? null}
                    worn={(id) => worn(slot, id)}
                    busy={busy}
                    onPick={async (itemId) => {
                      await put([{ slot, itemId }]);
                      setOpen(null);
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {loose.length > 0 ? (
        <>
          <h3 className="mt-4 text-xs uppercase tracking-wide text-gray-400">Also on the list</h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {loose.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded bg-neutral-900 p-1.5">
                <span className="flex min-w-0 items-center gap-2">
                  {entry.slot ? <span className="w-16 shrink-0 text-[11px] text-gray-500">{entry.slot}</span> : null}
                  <EntryLink entry={entry} />
                </span>
                {isOwner && (
                  <button disabled={busy} onClick={() => clearSlot(entry)} className="shrink-0 text-xs text-red-400 hover:text-red-300">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {message && <p className="mt-2 text-xs text-red-400">{message}</p>}
    </section>
  );
}

// The search and suggestions under an open slot
function SlotPicker({
  slot,
  suggestion,
  setName,
  current,
  worn,
  busy,
  onPick,
}: {
  slot: string;
  suggestion: PrebuiltItem[];
  setName: string | null;
  current: number | null;
  worn: (id: number) => boolean;
  busy: boolean;
  onPick: (itemId: number) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchItem[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/items/search?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        const j = (await res.json()) as { items?: SearchItem[] };
        const fits = SLOT_INVENTORY[slot] ?? [];
        // Items for this slot first; ones with no slot type yet after them
        const list = (j.items ?? []).filter((i) => !i.inventory_type || fits.includes(i.inventory_type));
        list.sort((a, b) => Number(!a.inventory_type) - Number(!b.inventory_type));
        setResults(list.slice(0, 15));
      } catch {
        /* aborted */
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, slot]);

  const shown = q.trim().length < 2 ? null : results;

  return (
    <div className="grid gap-3 border-t border-neutral-800 p-2 md:grid-cols-2">
      <div>
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search items for ${slot}…`}
          className="w-full rounded border border-neutral-600 bg-neutral-950 px-2 py-1 text-sm"
        />
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {shown === null ? (
            <li className="text-xs text-gray-500">Type at least 2 letters.</li>
          ) : shown.length === 0 ? (
            <li className="text-xs text-gray-500">No {slot.toLowerCase()} items match.</li>
          ) : (
            shown.map((i) => (
              <li key={i.id}>
                <PickButton
                  disabled={busy || i.id === current}
                  onClick={() => onPick(i.id)}
                  icon={iconUrlForFileId(i.icon) ?? (i.icon_name ? wowIconUrl(i.icon_name) : null)}
                  name={i.name}
                  color={i.quality_color ? `#${i.quality_color}` : null}
                  extra={
                    <>
                      {i.required_level ? <span className="text-gray-500">Lv {i.required_level}</span> : null}
                      {!i.inventory_type ? <span className="text-gray-600">slot unknown</span> : null}
                      {worn(i.id) ? <span className="text-green-400">✓</span> : null}
                    </>
                  }
                />
              </li>
            ))
          )}
        </ul>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-wide text-gray-500">{setName ? `Suggested by ${setName}` : "No set suggestions"}</p>
        <ol className="mt-1.5 flex flex-col gap-0.5">
          {suggestion.length === 0 && setName ? <li className="text-xs text-gray-500">The set has nothing for this slot.</li> : null}
          {suggestion.map((i, n) => (
            <li key={`${i.id}-${n}`}>
              <PickButton
                disabled={busy || i.id === current}
                onClick={() => onPick(i.id)}
                icon={i.icon ? wowIconUrl(i.icon) : null}
                name={i.name}
                color={i.color ?? null}
                prefix={n === 0 ? "Pick" : `#${n + 1}`}
                extra={
                  <>
                    {i.note ? <span className="text-gray-500">{i.note}</span> : null}
                    {worn(i.id) ? <span className="text-green-400">✓</span> : null}
                  </>
                }
              />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function PickButton({
  disabled,
  onClick,
  icon,
  name,
  color,
  prefix,
  extra,
}: {
  disabled: boolean;
  onClick: () => void;
  icon: string | null;
  name: string;
  color: string | null;
  prefix?: string;
  extra?: React.ReactNode;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-neutral-800 disabled:cursor-default disabled:opacity-60"
    >
      {prefix ? <span className="w-7 shrink-0 text-gray-500">{prefix}</span> : null}
      <Icon src={icon} size={18} />
      <span className="truncate" style={{ color: color ?? undefined }}>
        {name}
      </span>
      <span className="ml-auto flex shrink-0 gap-2 text-[10px]">{extra}</span>
    </button>
  );
}

function Icon({ src, size }: { src: string | null; size: number }) {
  return (
    <span className="shrink-0 overflow-hidden rounded border border-neutral-600 bg-neutral-800" style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" className="h-full w-full object-cover" />
      ) : null}
    </span>
  );
}

function EntryLink({ entry }: { entry: PreBisEntry }) {
  const color = entry.item?.quality_color ? `#${entry.item.quality_color}` : "#ffffff";
  const src = entry.item ? iconUrlForFileId(entry.item.icon) ?? (entry.item.icon_name ? wowIconUrl(entry.item.icon_name) : null) : null;
  return (
    <a href={`/items?itemId=${entry.item_id}`} onClick={(e) => e.stopPropagation()} className="flex min-w-0 items-center gap-2 hover:underline">
      <Icon src={src} size={28} />
      <span className="truncate text-sm" style={{ color }}>
        {entry.item?.name ?? `Item ${entry.item_id}`}
      </span>
    </a>
  );
}
