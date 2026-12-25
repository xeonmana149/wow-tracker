"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Script from "next/script";
import { supabase } from "../../../lib/supabase";
import { CopperCoin, GoldCoin, SilverCoin } from "../../MoneyIcons";
import { iconUrlForFileId, wowIconUrl } from "../../../lib/icons";
import Link from "next/link";
import type { GearItem } from "../../../lib/gearItem";
import { PREBIS_SELECT, gearTotals, type Total } from "../../../lib/gearTotals";
import { EnchantLine, useEnchants } from "./enchantData";
import LoadoutBar from "./LoadoutBar";
import ShareGoals from "./ShareGoals";
import GoalNext from "../../GoalNext";
import CurrencyCost from "../../CurrencyCost";
import { priceText, type Price as Price_, type Purse } from "../../../lib/currencies";
import type { GoalAction } from "../../../lib/goalTypes";
import type { TrackedList } from "../../../lib/trackedLists";
import { GEAR_SLOTS, LIST_NAME, SLOT_INVENTORY, type ListKind, sameKindSlots, type PrebisInfo, type PrebisSource, type PrebuiltItem, type PrebuiltSet } from "../../../lib/bisSlots";
import { Chance } from "../../SourceMark";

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

const SELECT = PREBIS_SELECT;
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
  owned = [],
  faction = null,
  characterName = null,
  purse = null,
  guide = null,
  kind = "prebis",
}: {
  guide?: TrackedList | null; // only shows this list, a guide's or a saved one
  kind?: ListKind; // what the list being edited is
  characterId: string;
  characterName?: string | null;
  purse?: Purse | null; // currencies held
  ownerId: string;
  items: PreBisEntry[];
  sets?: PrebuiltSet[];
  suggestedSetId?: string | null;
  equipped?: EquippedItem[];
  owned?: number[]; // had before, whatever is worn now (lib/ownedGear.ts)
  faction?: string | null;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const isOwner = !guide && userId === ownerId;
  const enchants = useEnchants();
  const [own, setOwn] = useState<PreBisEntry[]>(items);
  // The page was drawn again (another list loaded): take what it has now
  const [drawn, setDrawn] = useState(items);
  if (drawn !== items) {
    setDrawn(items);
    setOwn(items);
  }
  const [setId, setSetId] = useState(suggestedSetId ?? sets[0]?.id ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const set = sets.find((s) => s.id === setId) ?? null;
  const openSuggestion = open ? set?.slots.find((s) => s.slot === open) : undefined;
  const { info, house } = useItemInfo(
    [...own.map((e) => e.item_id), ...(openSuggestion ? [openSuggestion.pick, ...openSuggestion.alts].map((i) => i.id) : [])],
    faction
  );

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
  const has = (slot: string, itemId: number) => owned.includes(itemId) || worn(slot, itemId);
  const actions = useGoalActions(own.filter((e) => !(e.slot ? has(e.slot, e.item_id) : owned.includes(e.item_id))).map((e) => e.item_id), faction, characterName);
  const picked = GEAR_SLOTS.filter((s) => bySlot.has(s));
  const got = picked.filter((s) => has(s, bySlot.get(s)!.item_id)).length;

  // Everything on the list that a vendor sells for a currency, added up
  const owed: Price_[] = [];
  for (const e of own) {
    if (owned.includes(e.item_id) || equipped.some((g) => g.item_id === e.item_id)) continue;
    const s = forFaction(info[e.item_id]?.sources ?? [], faction).find((x) => x.tokens);
    for (const p of s?.tokens ?? []) {
      const had = owed.find((x) => x.name === p.name);
      if (had) had.n += p.n;
      else owed.push({ ...p });
    }
  }

  async function reload() {
    const { data, error } = await supabase.from("character_prebis").select(SELECT).eq("character_id", characterId).order("created_at", { ascending: true });
    if (error) setMessage(error.message);
    else setOwn((data ?? []).map(toEntry));
    enchants?.refresh();
  }

  // Puts items in slots: clears those slots first (and the same items
  // anywhere else, since an item can be on the list only once)
  async function put(rows: { slot: string; itemId: number }[], clear: PreBisEntry[] = []) {
    if (!userId || rows.length === 0) return;
    setBusy(true);
    setMessage("");
    try {
      const slots = rows.map((r) => r.slot);
      const ids = rows.map((r) => r.itemId);
      const replaced = own.filter((e) => [...bySlot.entries()].some(([s, x]) => x.id === e.id && slots.includes(s)) || ids.includes(e.item_id) || clear.some((c) => c.id === e.id));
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
      if (error) {
        // Put back what was cleared for it
        if (replaced.length) await supabase.from("character_prebis").insert(replaced.map((e) => ({ character_id: characterId, user_id: userId, item_id: e.item_id, slot: e.slot })));
        throw new Error(error.message);
      }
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
    // Slots the set leaves empty (an off hand for a two-hander) are cleared too
    const others = mode !== "replace" ? [] : own.filter((e) => e.slot && !set.slots.some((s) => s.slot === e.slot) && (GEAR_SLOTS as readonly string[]).includes(e.slot));
    await put(rows, others);
  }

  const shownSlots = isOwner ? [...GEAR_SLOTS] : GEAR_SLOTS.filter((s) => bySlot.has(s));

  return (
    <section className="@container rounded bg-neutral-800 p-4">
      <Script id="wowhead-tooltip-config" strategy="afterInteractive">
        {`window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false };`}
      </Script>
      <Script src="https://wow.zamimg.com/js/tooltips.js" strategy="afterInteractive" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{LIST_NAME[guide?.kind ?? kind]}</h2>
        <Link href={`/character/${characterId}/compare?a=worn&b=${encodeURIComponent(guide?.key ?? "prebis")}`} className="text-xs text-amber-300 hover:underline">
          Compare with what&apos;s equipped
        </Link>
        <Link href={`/character/${characterId}/ready`} className="text-xs text-amber-300 hover:underline">Raid checklist</Link>
        {picked.length ? (
          <span className="flex items-center gap-2 text-xs text-gray-300" title="Items on the list this character has, worn now or not">
            <span className="h-2 w-28 overflow-hidden rounded-full bg-neutral-900">
              <span className="block h-full rounded-full bg-green-500" style={{ width: `${(got / picked.length) * 100}%` }} />
            </span>
            <span className="tabular-nums">
              <b className={got === picked.length ? "text-green-400" : "text-white"}>{got}</b>/{picked.length} owned
            </span>
          </span>
        ) : null}
      </div>

      {guide && (
        <p className="mt-2 text-xs text-gray-400">
          {guide.suggested ? <>Suggested, since {characterName ?? "this character"} has no {LIST_NAME[guide.kind]} list saved: </> : "Saved list: "}
          {guide.url ? <a href={guide.url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">{guide.name}</a> : guide.name}
          {guide.updated && `, updated ${new Date(`${guide.updated}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "UTC" })}`}. {guide.note}
        </p>
      )}
      {!guide && <LoadoutBar characterId={characterId} isOwner={isOwner} onLoaded={reload} />}
      {isOwner && (
        <ShareGoals
          characterId={characterId}
          actions={actions}
          missing={own
            .filter((e) => e.item && !owned.includes(e.item_id) && !equipped.some((g) => g.item_id === e.item_id))
            .map((e) => ({ itemId: e.item_id, name: e.item!.name, color: e.item!.quality_color ? `#${e.item!.quality_color.replace("#", "")}` : null, slot: e.slot ?? "Other" }))}
        />
      )}

      {isOwner && sets.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-neutral-900/60 p-2 text-xs">
          <span className="text-gray-400">Pre-built set</span>
          <select
            value={setId ?? ""}
            onChange={(e) => setSetId(e.target.value)}
            className="min-w-0 max-w-full rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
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
          <GuideLinks set={set} />
        </div>
      ) : null}
      {!guide && !isOwner && set?.guides?.length ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-400">
          {set.name} guides: <GuideLinks set={set} />
        </p>
      ) : null}

      <p className="mt-2 text-xs text-gray-500">
        {isOwner
          ? "Click a slot to search the site's items for it, or to pick from the set's suggestions."
          : "What this character's aiming to wear in each slot."}
      </p>

      {owed.length > 0 && (
        <p className="mt-2 rounded bg-neutral-900/60 p-2 text-xs text-gray-300">
          <b>Still to buy with currency:</b> <CurrencyCost price={owed} purse={purse} />
          {!purse && <span className="text-gray-500"> · how many {characterName ?? "this character"} has shows after a sync with addon 1.9.34</span>}
        </p>
      )}

      {shownSlots.length === 0 && loose.length === 0 ? (
        <p className="mt-3 text-sm text-gray-400">Nothing chosen yet.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-1.5 @2xl:grid-cols-2">
          {shownSlots.map((slot) => {
            const entry = bySlot.get(slot);
            const suggestion = set?.slots.find((s) => s.slot === slot);
            const isOpen = open === slot;
            const have = !!entry && has(slot, entry.item_id);
            const on = !!entry && worn(slot, entry.item_id);
            return (
              <li
                key={slot}
                className={`min-w-0 rounded border ${have ? "border-green-500/50 bg-green-950/30" : "border-transparent bg-neutral-900"} ${isOpen ? "@2xl:col-span-2" : ""}`}
              >
                <div
                  className={`flex items-center gap-2 p-1.5 ${isOwner ? "cursor-pointer hover:bg-neutral-800/60" : ""}`}
                  onClick={isOwner ? () => setOpen(isOpen ? null : slot) : undefined}
                >
                  <span className="w-14 shrink-0 text-[11px] text-gray-500">{slot}</span>
                  {entry ? (
                    <ItemDetails entry={entry} info={info[entry.item_id]} faction={faction} have={have} on={on} house={house} purse={purse} placed={!!actions[entry.item_id]?.at} />
                  ) : (
                    <span className="text-xs text-gray-600">{isOwner ? "Choose…" : "—"}</span>
                  )}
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
                {entry && !have && (actions[entry.item_id]?.craft || actions[entry.item_id]?.at) ? (
                  <div className="border-t border-neutral-800 px-1.5 py-1 @md:pl-[4.5rem]">
                    <GoalNext action={actions[entry.item_id]} />
                  </div>
                ) : null}
                {entry ? <EnchantLine slot={slot} itemId={entry.item_id} have={on} /> : null}
                {isOpen ? (
                  <SlotPicker
                    slot={slot}
                    suggestion={suggestion ? [suggestion.pick, ...suggestion.alts] : []}
                    setName={set ? `${set.name} · ${set.source}` : null}
                    current={entry?.item_id ?? null}
                    worn={(id) => has(slot, id)}
                    info={info}
                    faction={faction}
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
                  <ItemDetails entry={entry} info={info[entry.item_id]} faction={faction} have={owned.includes(entry.item_id)} house={house} purse={purse} />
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
      {picked.length ? <ListTotals entries={picked.map((s) => bySlot.get(s)!)} /> : null}
      <p className="mt-3 text-[10px] text-gray-500">
        Hover an item for its Wowhead tooltip. Labels show whether a drop chance is Forever&apos;s or Classic&apos;s, which may differ.
        {house ? ` Prices are from the ${house}.` : ""}
      </p>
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
  info,
  faction,
  busy,
  onPick,
}: {
  slot: string;
  suggestion: PrebuiltItem[];
  setName: string | null;
  current: number | null;
  worn: (id: number) => boolean;
  info: Record<number, PrebisInfo>;
  faction: string | null;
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
                  itemId={i.id}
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
                itemId={i.id}
                disabled={busy || i.id === current}
                onClick={() => onPick(i.id)}
                icon={i.icon ? wowIconUrl(i.icon) : null}
                name={i.name}
                // the items table's quality (the set's own colour until it loads)
                color={info[i.id]?.quality ?? i.color ?? null}
                prefix={n === 0 ? "Pick" : `#${n + 1}`}
                extra={
                  <>
                    {info[i.id]?.ilvl ? <span className="text-gray-400">iLvl {info[i.id].ilvl}</span> : null}
                    {i.note ? <span className="text-gray-500">{i.note}</span> : null}
                    {info[i.id] ? <span className="max-w-48 truncate text-gray-400">{sourceSummary(info[i.id], faction)}</span> : null}
                    {info[i.id]?.ah?.price ? <Price copper={info[i.id].ah!.price} /> : null}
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

// An item to pick: its Wowhead tooltip on hover, and a link to its page on
// the site (sources, auction house prices)
function PickButton({
  itemId,
  disabled,
  onClick,
  icon,
  name,
  color,
  prefix,
  extra,
}: {
  itemId: number;
  disabled: boolean;
  onClick: () => void;
  icon: string | null;
  name: string;
  color: string | null;
  prefix?: string;
  extra?: React.ReactNode;
}) {
  return (
    <span className="flex items-center rounded hover:bg-neutral-800">
      {/* A Wowhead link, since its script only gives links tooltips; a click
          picks the item instead of opening Wowhead */}
      <a
        href={wowheadItem(itemId)}
        data-wowhead={`item=${itemId}&domain=forever`}
        role="button"
        aria-disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          if (!disabled) onClick();
        }}
        className={`flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5 text-left text-xs ${disabled ? "cursor-default opacity-60" : "cursor-pointer"}`}
      >
        {prefix ? <span className="w-7 shrink-0 text-gray-500">{prefix}</span> : null}
        <Icon src={icon} size={18} />
        <span className="truncate" style={{ color: color ?? undefined }}>
          {name}
        </span>
        <span className="ml-auto flex shrink-0 gap-2 text-[10px]">{extra}</span>
      </a>
      <a href={`/auction/item/${itemId}`} target="_blank" rel="noreferrer" title="Item page: sources and auction house prices" className="shrink-0 px-1 text-[10px] text-gray-500 hover:text-gray-200">
        ↗
      </a>
    </span>
  );
}

function Icon({ src, size, ring = false }: { src: string | null; size: number; ring?: boolean }) {
  return (
    <span
      className={`block shrink-0 overflow-hidden rounded border bg-neutral-800 ${ring ? "border-green-400 shadow-[0_0_6px_rgba(74,222,128,0.6)]" : "border-neutral-600"}`}
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} loading="lazy" className="h-full w-full object-cover" />
      ) : null}
    </span>
  );
}

// The item on a slot: icon and name (Wowhead link and tooltip), then its
// item level, where it comes from (with the drop chance) and what it costs
// on the auction house
function ItemDetails({
  entry,
  info,
  faction,
  have,
  on = false,
  house,
  purse,
  placed = false,
}: {
  placed?: boolean; // the row under it says where it drops
  entry: PreBisEntry;
  info: PrebisInfo | undefined;
  faction: string | null;
  have: boolean;
  on?: boolean; // and wearing it
  house: string | null;
  purse: Purse | null;
}) {
  const color = entry.item?.quality_color ? `#${entry.item.quality_color}` : "#ffffff";
  const src = entry.item ? iconUrlForFileId(entry.item.icon) ?? (entry.item.icon_name ? wowIconUrl(entry.item.icon_name) : null) : null;
  const sources = info ? forFaction(info.sources, faction) : [];
  const first = sources[0];
  const others = sources.length - 1 + (info?.more ?? 0);
  const sold = have ? undefined : sources.find((s) => s.kind === "vendor" && (s.tokens || s.copper));
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <a href={wowheadItem(entry.item_id)} target="_blank" rel="noreferrer" onClick={stop} className="shrink-0">
        <Icon src={src} size={32} ring={have} />
      </a>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <a href={wowheadItem(entry.item_id)} target="_blank" rel="noreferrer" onClick={stop} className="truncate text-sm hover:underline" style={{ color }}>
            {entry.item?.name ?? `Item ${entry.item_id}`}
          </a>
          {have ? <span className="shrink-0 rounded bg-green-500/20 px-1 text-[10px] font-semibold text-green-300">✓ {on ? "Equipped" : "Has it"}</span> : null}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] text-gray-400">
          {info?.ilvl ? <span className="text-gray-300">iLvl {info.ilvl}</span> : null}
          {info ? (
            first ? (
              <span className="min-w-0 truncate" title={sources.map(sourceText).join("\n") + (info.more ? `\n…and ${info.more} more` : "")}>
                <SourceText s={first} onClick={stop} />
                {others > 0 ? <span className="text-gray-500"> +{others} more</span> : null}
              </span>
            ) : info.place ? (
              <span>From {info.place}</span>
            ) : placed ? null : (
              <span className="text-gray-600">Source unknown</span>
            )
          ) : (
            <span className="text-gray-600">…</span>
          )}
        </span>
        {sold ? (
          <span className="block text-[11px] text-gray-300">
            {sold === first ? "Costs" : `${sold.name} sells it for`}{" "}
            {sold.tokens ? <CurrencyCost price={sold.tokens} purse={purse} /> : null}
            {sold.tokens && sold.copper ? " and " : null}
            {sold.copper ? <Price copper={sold.copper} /> : null}
          </span>
        ) : null}
        {info?.ah ? (
          <a href={`/auction/item/${entry.item_id}`} onClick={stop} className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-200" title={house ?? undefined}>
            {info.ah.price ? (
              <>
                AH <Price copper={info.ah.price} /> <span className="text-gray-500">· {info.ah.listed} listed</span>
              </>
            ) : (
              <>
                None on the AH · last sold <Price copper={info.ah.sold} />
              </>
            )}
          </a>
        ) : null}
      </span>
    </span>
  );
}

// Everything the list's items add up to: their stats, the plain bonuses of
// their Equip: lines and active set bonuses, their sets, and the effects
// that aren't a number (procs, Use:, class-specific)
function ListTotals({ entries }: { entries: PreBisEntry[] }) {
  const { gear, asked } = useGearStats(entries.map((e) => e.item_id));
  const t = useMemo(() => gearTotals(entries.flatMap((e) => gear[e.item_id] ?? [])), [entries, gear]);
  const without = asked ? entries.filter((e) => !gear[e.item_id]).map((e) => e.item?.name ?? `item ${e.item_id}`) : [];
  if (!asked) return <p className="mt-4 text-xs text-gray-400">Adding up this list...</p>;
  if (!t.stats.length && !t.bonuses.length && !t.sets.length && !t.effects.length)
    return <p className="mt-4 text-xs text-gray-400">Couldn&apos;t add up this list right now.</p>;
  const row = (x: Total) => (
    <li key={x.key} className="flex justify-between gap-3" title={x.from.map((f) => `${f.name}: +${f.value}${x.unit}`).join("\n")}>
      <span className="text-gray-300">{x.label}</span>
      <span className="font-semibold text-green-300">
        +{x.value}
        {x.unit}
      </span>
    </li>
  );
  const heading = (s: string) => <h4 className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">{s}</h4>;
  return (
    <div className="mt-4 rounded border border-neutral-700 bg-neutral-900/60 p-3">
      <h3 className="text-sm font-semibold text-amber-200">What this list adds up to</h3>
      {without.length ? <p className="mt-1 text-xs text-amber-300">Not counted, no stats found: {without.join(", ")}</p> : null}
      <div className="mt-2 grid gap-4 text-xs @lg:grid-cols-3">
        {t.stats.length ? (
          <div>
            {heading("Stats")}
            <ul className="flex flex-col gap-0.5">{t.stats.map(row)}</ul>
          </div>
        ) : null}
        {t.bonuses.length ? (
          <div>
            {heading("Bonuses")}
            <ul className="flex flex-col gap-0.5">{t.bonuses.map(row)}</ul>
          </div>
        ) : null}
        {t.sets.length ? (
          <div>
            {heading("Set bonuses")}
            <ul className="flex flex-col gap-2">
              {t.sets.map((s) => (
                <li key={s.name}>
                  <span className="font-semibold text-yellow-200">
                    {s.name} ({s.have}
                    {s.max ? `/${s.max}` : ""})
                  </span>
                  <ul className="mt-0.5 flex flex-col gap-0.5">
                    {s.bonuses.map((b) => (
                      <li key={`${b.pieces}${b.text}`} className={b.active ? "text-[#1eff00]" : "text-gray-500"}>
                        ({b.pieces}) {b.text}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {t.effects.length ? (
        <div className="mt-3 text-xs">
          {heading("Special effects")}
          <ul className="flex flex-col gap-0.5">
            {t.effects.map((e, n) => (
              <li key={n}>
                <span className="text-[#1eff00]">{e.text}</span> <span className="text-gray-500">· {e.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-2 text-[10px] text-gray-500">
        Hover a total for what it comes from. Set bonuses count once you have enough pieces of the set on the list; buffs, talents and enchants aren&apos;t included here (Compare counts enchants).
      </p>
    </div>
  );
}

function GuideLinks({ set }: { set: PrebuiltSet | null }) {
  return (
    <>
      {(set?.guides ?? []).map((g) => (
        <a key={g.url} href={g.url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline">
          {g.label} ↗
        </a>
      ))}
    </>
  );
}

const wowheadItem = (id: number) => `https://www.wowhead.com/forever/item=${id}`;

// Quests the other faction can't do are left out
function forFaction(sources: PrebisSource[], faction: string | null) {
  return sources.filter((s) => !s.faction || !faction || s.faction === faction);
}

function chanceText(c: number) {
  return `${c >= 10 ? Math.round(c) : c >= 1 ? +c.toFixed(1) : c < 0.01 ? "under 0.01" : +c.toFixed(2)}%`;
}

const KIND_LABEL: Record<PrebisSource["kind"], string> = {
  drop: "Drops from",
  quest: "Quest:",
  vendor: "Sold by",
  object: "Found in",
  crafted: "Crafted:",
  container: "Found in",
};

// What a vendor asks for it
function costText(s: PrebisSource) {
  if (s.tokens) return priceText(s.tokens);
  if (!s.copper) return "";
  const g = Math.floor(s.copper / 10000);
  return `${g ? `${g}g ` : ""}${Math.floor((s.copper % 10000) / 100)}s`;
}

function sourceText(s: PrebisSource) {
  return [`${KIND_LABEL[s.kind]} ${s.name}`, s.zone, costText(s), s.chance != null ? chanceText(s.chance) : ""].filter(Boolean).join(" · ");
}

// One line for the picker's suggestions
function sourceSummary(info: PrebisInfo, faction: string | null) {
  const s = forFaction(info.sources, faction)[0];
  return s ? sourceText(s) : info.place ? `From ${info.place}` : "";
}

function SourceText({ s, onClick }: { s: PrebisSource; onClick: (e: React.MouseEvent) => void }) {
  return (
    <>
      {s.name !== "World drop" && <span className="text-gray-500">{KIND_LABEL[s.kind]} </span>}
      {s.url ? (
        <a href={s.url} target="_blank" rel="noreferrer" onClick={onClick} className="text-gray-200 hover:underline">
          {s.name}
        </a>
      ) : (
        <span className="text-gray-200">{s.name}</span>
      )}
      {s.zone ? <span> · {s.zone}</span> : null}
      {s.later ? (
        <span className="text-amber-200"> · not out yet</span>
      ) : s.chance != null && s.name !== "World drop" ? (
        <span className="text-amber-200"> · <Chance text={chanceText(s.chance)} forever={s.forever} /></span>
      ) : null}
    </>
  );
}

// Gold and silver (copper only for cheap things)
function Price({ copper }: { copper: number }) {
  const g = Math.floor(copper / 10000);
  const sv = Math.floor((copper % 10000) / 100);
  const c = copper % 100;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums text-gray-200">
      {g > 0 ? (
        <span className="inline-flex items-center gap-0.5">
          {g.toLocaleString()}
          <GoldCoin size={11} />
        </span>
      ) : null}
      {sv > 0 || g === 0 ? (
        <span className="inline-flex items-center gap-0.5">
          {sv}
          <SilverCoin size={11} />
        </span>
      ) : null}
      {g === 0 && c > 0 ? (
        <span className="inline-flex items-center gap-0.5">
          {c}
          <CopperCoin size={11} />
        </span>
      ) : null}
    </span>
  );
}

// What to do about the items still needed (lib/goals.ts)
function useGoalActions(ids: number[], faction: string | null, character: string | null) {
  const [actions, setActions] = useState<Record<number, GoalAction>>({});
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (!key) return;
    let live = true;
    const q = new URLSearchParams({ ids: key, ...(faction ? { faction } : {}), ...(character ? { character } : {}) });
    fetch(`/api/items/goal-actions?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items: Record<number, GoalAction> } | null) => {
        if (live && j) setActions(j.items);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key, faction, character]);
  return actions;
}

// The items' stats as Forever has them (/api/items/gear-stats)
function useGearStats(ids: number[]) {
  const [gear, setGear] = useState<Record<number, GearItem>>({});
  const [done, setDone] = useState("");
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (!key) return;
    let live = true;
    fetch(`/api/items/gear-stats?ids=${key}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { items: Record<number, GearItem> } | null) => {
        if (!live) return;
        if (j) setGear(j.items);
        setDone(key);
      })
      .catch(() => live && setDone(key));
    return () => {
      live = false;
    };
  }, [key]);
  return { gear, asked: done === key };
}

// Fetches /api/items/prebis-info for the items it hasn't seen yet
function useItemInfo(ids: number[], faction: string | null) {
  const [info, setInfo] = useState<Record<number, PrebisInfo>>({});
  const [house, setHouse] = useState<string | null>(null);
  const asked = useRef(new Set<number>());
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
  useEffect(() => {
    const want = key ? key.split(",").map(Number).filter((id) => !asked.current.has(id)) : [];
    if (!want.length) return;
    for (const id of want) asked.current.add(id);
    fetch(`/api/items/prebis-info?ids=${want.join(",")}${faction ? `&faction=${encodeURIComponent(faction)}` : ""}`)
      .then((r) => r.json())
      .then((j: { house: string | null; items: Record<number, PrebisInfo> }) => {
        setHouse(j.house);
        setInfo((old) => ({ ...old, ...j.items }));
      })
      .catch(() => {
        for (const id of want) asked.current.delete(id);
      });
  }, [key, faction]);
  return { info, house };
}
