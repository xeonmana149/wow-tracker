"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { iconUrlForFileId, wowIconUrl } from "../../../lib/icons";
import { gearSlotsFor, type BisItem, type BisSlot, type BisSpec } from "../../../lib/bisSlots";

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

// What this character's aiming to wear in each slot. Since 2026-12-08 the
// base is the classicwowforever.com pre-BiS list for their class and spec
// (lib/bis.ts); anything they add from the Items page ("Add to Pre-BiS
// list", character_prebis) replaces the list's pick in that slot. Each slot
// says whether they already wear the pick or one of its alternatives.
export default function PreBisCard({
  ownerId,
  items,
  lists = [],
  defaultKey = null,
  equipped = [],
}: {
  characterId: string;
  ownerId: string;
  items: PreBisEntry[];
  lists?: BisSpec[];
  defaultKey?: string | null;
  equipped?: EquippedItem[];
}) {
  const [isOwner, setIsOwner] = useState(false);
  const [own, setOwn] = useState<PreBisEntry[]>(items);
  const [specKey, setSpecKey] = useState(defaultKey ?? lists[0]?.key ?? null);
  const [message, setMessage] = useState("");
  const list = lists.find((l) => l.key === specKey) ?? null;

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setIsOwner(data.user?.id === ownerId));
  }, [ownerId]);

  async function removeItem(id: string) {
    const previous = own;
    setOwn((l) => l.filter((i) => i.id !== id));
    const { error } = await supabase.from("character_prebis").delete().eq("id", id);
    if (error) {
      setMessage(error.message);
      setOwn(previous);
    }
  }

  // Own picks matched to the list's slots (rings and trinkets fill the
  // first free one); the rest are listed under the slots
  const { bySlot, loose } = useMemo(() => {
    const bySlot = new Map<string, PreBisEntry>();
    const loose: PreBisEntry[] = [];
    for (const e of own) {
      const target = list?.slots.find((s) => !bySlot.has(s.slot) && e.slot && gearSlotsFor(s.slot).includes(e.slot));
      if (target) bySlot.set(target.slot, e);
      else loose.push(e);
    }
    return { bySlot, loose };
  }, [own, list]);

  const worn = (s: BisSlot, id: number) => equipped.some((g) => g.item_id === id && gearSlotsFor(s.slot).includes(g.slot));
  const have = list ? list.slots.filter((s) => (bySlot.get(s.slot) ? worn(s, bySlot.get(s.slot)!.item_id) : worn(s, s.id))).length : 0;

  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Pre-BiS</h2>
        {lists.length > 1 ? (
          <select
            value={specKey ?? ""}
            onChange={(e) => setSpecKey(e.target.value)}
            className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1 text-xs"
            aria-label="Spec list"
          >
            {lists.map((l) => (
              <option key={l.key} value={l.key}>
                {l.spec}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {list ? (
        <p className="mt-1 text-xs text-gray-500">
          Based on the{" "}
          <a href={list.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
            {list.spec} pre-BiS list
          </a>{" "}
          from classicwowforever.com · wearing {have} of {list.slots.length}. Items added from the{" "}
          <a href="/items" className="text-blue-400 hover:underline">
            Items page
          </a>{" "}
          replace the list&apos;s pick in their slot. Click a slot for the alternatives.
        </p>
      ) : (
        <p className="mt-1 text-xs text-gray-500">
          What this character&apos;s aiming to wear in each slot. Add items from the{" "}
          <a href="/items" className="text-blue-400 hover:underline">
            Items page
          </a>{" "}
          - click any result, then &quot;Add to Pre-BiS list&quot; in its details panel.
        </p>
      )}

      {list ? (
        <ul className="mt-3 grid gap-1.5 md:grid-cols-2">
          {list.slots.map((s) => {
            const mine = bySlot.get(s.slot);
            const wornAlt = s.alts.findIndex((a) => worn(s, a.id));
            return (
              <li key={s.slot} className="rounded bg-neutral-900">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-2 p-1.5">
                    <span className="w-16 shrink-0 text-[11px] text-gray-500">{s.slot}</span>
                    {mine ? (
                      <OwnPick entry={mine} />
                    ) : (
                      <ItemLink item={s} color={s.color} size={28} />
                    )}
                    <span className="ml-auto shrink-0 text-[11px]">
                      {worn(s, mine ? mine.item_id : s.id) ? (
                        <span className="text-green-400">✓ Wearing</span>
                      ) : wornAlt >= 0 && !mine ? (
                        <span className="text-yellow-300">Wearing #{wornAlt + 2}</span>
                      ) : null}
                    </span>
                    {mine && isOwner ? (
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          removeItem(mine.id);
                        }}
                        className="shrink-0 text-[11px] text-red-400 hover:text-red-300"
                        title="Remove your pick and go back to the list's"
                      >
                        ✕
                      </button>
                    ) : null}
                  </summary>
                  <ol className="flex flex-col gap-1 border-t border-neutral-800 px-2 py-1.5">
                    {mine ? (
                      <li className="flex items-center gap-2 text-xs text-gray-400">
                        <span className="w-5 shrink-0 text-gray-500">List</span>
                        <ItemLink item={s} color={s.color} size={18} />
                        {worn(s, s.id) ? <span className="ml-auto text-green-400">✓</span> : null}
                      </li>
                    ) : null}
                    {s.alts.map((a, i) => (
                      <li key={`${a.id}-${i}`} className="flex items-center gap-2 text-xs">
                        <span className="w-5 shrink-0 text-gray-500">#{i + 2}</span>
                        <ItemLink item={a} size={18} />
                        {a.note ? <span className="shrink-0 text-[10px] text-gray-500">{a.note}</span> : null}
                        {worn(s, a.id) ? <span className="ml-auto text-green-400">✓</span> : null}
                      </li>
                    ))}
                    {s.alts.length === 0 && !mine ? <li className="text-xs text-gray-500">No alternatives listed.</li> : null}
                  </ol>
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}

      {loose.length > 0 ? (
        <>
          {list ? <h3 className="mt-4 text-xs uppercase tracking-wide text-gray-400">Also on this character&apos;s list</h3> : null}
          <ul className="mt-2 flex flex-col gap-1.5">
            {loose.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 rounded bg-neutral-900 p-1.5">
                <span className="flex min-w-0 items-center gap-2">
                  {entry.slot ? <span className="w-16 shrink-0 text-[11px] text-gray-500">{entry.slot}</span> : null}
                  <OwnPick entry={entry} />
                </span>
                {isOwner && (
                  <button onClick={() => removeItem(entry.id)} className="shrink-0 text-xs text-red-400 hover:text-red-300">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : !list ? (
        <p className="mt-3 text-sm text-gray-400">Nothing on the Pre-BiS list yet.</p>
      ) : null}

      {message && <p className="mt-2 text-xs text-red-400">{message}</p>}
    </section>
  );
}

function Icon({ src, size }: { src: string | null; size: number }) {
  return (
    <span
      className="shrink-0 overflow-hidden rounded border border-neutral-600 bg-neutral-800"
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" className="h-full w-full object-cover" />
      ) : null}
    </span>
  );
}

function ItemLink({ item, color, size }: { item: BisItem; color?: string | null; size: number }) {
  return (
    <a
      href={`https://www.wowhead.com/forever/item=${item.id}`}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="flex min-w-0 items-center gap-2 hover:underline"
    >
      <Icon src={item.icon ? wowIconUrl(item.icon) : null} size={size} />
      <span className="truncate text-sm" style={{ color: color ?? undefined, fontSize: size < 24 ? 12 : undefined }}>
        {item.name}
      </span>
    </a>
  );
}

function OwnPick({ entry }: { entry: PreBisEntry }) {
  const color = entry.item?.quality_color ? `#${entry.item.quality_color}` : "#ffffff";
  const src = entry.item ? iconUrlForFileId(entry.item.icon) ?? (entry.item.icon_name ? wowIconUrl(entry.item.icon_name) : null) : null;
  return (
    <a
      href={`https://www.wowhead.com/forever/item=${entry.item_id}`}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="flex min-w-0 items-center gap-2 hover:underline"
      title="Your pick"
    >
      <Icon src={src} size={28} />
      <span className="truncate text-sm" style={{ color }}>
        {entry.item?.name ?? `Item ${entry.item_id}`}
      </span>
      <span className="shrink-0 rounded bg-blue-900/60 px-1 text-[10px] text-blue-200">yours</span>
    </a>
  );
}
