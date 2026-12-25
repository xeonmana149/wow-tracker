"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GEAR_SLOTS, LIST_NAME, sameKindSlots, type ListKind } from "../../../lib/bisSlots";
import type { Purse } from "../../../lib/currencies";
import { listLoadouts, loadIntoPrebis, saveLoadout } from "../../../lib/loadouts";
import { supabase } from "../../../lib/supabase";
import type { TrackedItem, TrackedList } from "../../../lib/trackedLists";
import { itemHref } from "../../auction/ui";
import ListToggle, { setListKind, useListKind } from "../../ListToggle";
import { useEnchants } from "./enchantData";
import PreBisCard, { type PreBisEntry } from "./PreBisCard";

export type WornItem = { slot: string; item_id: number | null; name: string | null; color: string | null };
type Lists = Record<ListKind, TrackedList | null>;

const entry = (i: TrackedItem): PreBisEntry => ({
  id: `${i.slot}${i.id}`, item_id: i.id, slot: i.slot || null,
  item: { name: i.name, quality_color: i.color?.replace("#", "") ?? null, icon: i.icon, icon_name: i.iconName },
});

// A character's Pre-BiS and BiS lists: one at a time, or both next to what
// they're wearing. `children` is the card the owner edits, which holds one
// list at a time; without a list of their own a guide's shows instead.
export default function GearLists({ characterId, characterName, ownerId, faction, purse, worn, owned, lists, enchants, children }: {
  characterId: string; characterName: string; ownerId: string; faction: string | null; purse: Purse | null;
  worn: WornItem[]; owned: number[]; lists: Lists; enchants?: React.ReactNode; children: React.ReactNode;
}) {
  const kind = useListKind();
  const router = useRouter();
  const [both, setBoth] = useState(false);
  const [editing, setEditing] = useState(false);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [said, setSaid] = useState<ListKind | null>(null); // the list the message is about
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setMine(data.session?.user.id === ownerId));
  }, [ownerId]);

  const list = lists[kind];
  const own = list?.editable ?? false;

  // Opens the list shown for editing: a guide's is copied to one of their
  // own first. The list that was in use is saved, so both are kept.
  async function editThis() {
    if (!list) return;
    setBusy(true);
    setMessage("");
    setSaid(kind);
    try {
      const saved = await listLoadouts(characterId);
      if (saved.error) throw new Error(saved.error);
      let target = list.suggested ? undefined : saved.list.find((l) => `l-${l.id}` === list.key);
      if (!target) {
        const r = await saveLoadout({ characterId, name: `My ${LIST_NAME[kind]}`, kind, items: list.items.map((i) => ({ slot: i.slot, id: i.id, name: i.name, icon: i.iconName, quality: i.color })), source: list.name });
        if (!r.loadout) throw new Error(r.error ?? "Couldn't save the list.");
        target = r.loadout;
      }
      const r = await loadIntoPrebis(characterId, target, "update");
      if (r.error) throw new Error(r.error);
      setEditing(false);
      setMessage(`You're now editing your ${LIST_NAME[kind]} list.${r.skipped ? ` ${r.skipped} item${r.skipped === 1 ? " isn't" : "s aren't"} on the site yet and ${r.skipped === 1 ? "was" : "were"} left out.` : ""} Your other list is saved; use the switch to go back to it.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    router.refresh();
    setBusy(false);
  }
  return (
    <section id="lists" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded bg-neutral-800 p-3">
        <h2 className="mr-auto font-bold">Gear lists</h2>
        <ListToggle />
        <button
          type="button"
          aria-pressed={both}
          className={`tab-btn ${both ? "tab-btn-active" : ""}`}
          onClick={() => {
            setBoth(!both);
            // Picks may have changed on the card since the page was drawn
            if (!both) router.refresh();
          }}
        >
          Side by side
        </button>
      </div>
      {enchants}
      {message && said === kind && <p role="status" className="rounded bg-neutral-800 p-3 text-sm text-gray-200">{message}</p>}
      {both ? (
        <SideBySide characterId={characterId} name={characterName} worn={worn} owned={owned} lists={lists} open={(k) => { setListKind(k); setBoth(false); }} />
      ) : own ? null : list ? (
        <>
          {mine && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <button type="button" disabled={busy} onClick={editThis} className="rounded bg-blue-600 px-3 py-1.5 text-white disabled:opacity-50">
                {busy ? "Saving…" : list.suggested ? `Make this my own ${LIST_NAME[kind]} list` : `Edit my ${LIST_NAME[kind]} list`}
              </button>
              <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className="text-amber-300 hover:underline">{editing ? "Hide loadouts" : "Loadouts and the list in use"}</button>
            </p>
          )}
          <PreBisCard key={list.key} guide={list} characterId={characterId} ownerId={ownerId} characterName={characterName} items={list.items.map(entry)} equipped={worn} owned={owned} faction={faction} purse={purse} />
        </>
      ) : (
        <p className="rounded bg-neutral-800 p-4 text-sm text-gray-400">There&apos;s no {LIST_NAME[kind]} list for {characterName} yet, and no guide to suggest one.</p>
      )}
      {/* Stays on the page while hidden, so edits aren't lost by looking at the other list */}
      <div hidden={both || !(own || (mine && (editing || !list)))}>{children}</div>
    </section>
  );
}

function SideBySide({ characterId, name, worn, owned, lists, open }: { characterId: string; name: string; worn: WornItem[]; owned: number[]; lists: Lists; open: (k: ListKind) => void }) {
  const kinds = (["prebis", "bis"] as const).filter((k) => lists[k]);
  const view = useEnchants()?.view;
  // The enchant on what they wear, or the one it should have
  const enchant = (slot: string) => {
    const r = view?.rows.find((x) => x.slot === slot);
    if (!r || (r.optional && !r.now)) return null;
    const done = r.status === "best" || r.status === "good";
    return <span className={`block text-xs ${done ? "text-[#1eff00]" : "text-red-200"}`}>{done ? r.now?.label : `${r.now ? r.now.label : "No enchant"} → ${r.best.label}`}</span>;
  };
  const on = (id: number) => worn.some((g) => g.item_id === id);
  const has = (id: number) => on(id) || owned.includes(id);
  const at = (l: TrackedList | null, slot: string) => l?.items.find((i) => i.slot === slot);
  const rows = GEAR_SLOTS.map((slot) => ({ slot, worn: worn.find((g) => g.slot === slot && g.item_id), prebis: at(lists.prebis, slot), bis: at(lists.bis, slot) })).filter((r) => r.worn || r.prebis || r.bis);
  // A ring or trinket can sit in either of its two slots
  const inBoth = (i: TrackedItem | undefined, k: ListKind) => !!i && !!lists[k]?.items.some((x) => x.id === i.id && sameKindSlots(i.slot).includes(x.slot));
  const stats = (a: string, b: string) => `/character/${characterId}/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;
  const cell = (i: TrackedItem | undefined, k: ListKind) =>
    !i ? <span className="text-gray-500">Nothing</span> : (
      <>
        <Link href={itemHref(i.id)} className="font-semibold hover:underline" style={{ color: i.color ?? undefined }}>{i.name}</Link>
        {on(i.id) ? <span className="block text-xs text-emerald-300">Equipped</span> : has(i.id) ? <span className="block text-xs text-emerald-300">Has it</span> : k === "bis" && inBoth(i, "prebis") ? <span className="block text-xs text-gray-400">Same as Pre-BiS</span> : null}
      </>
    );
  return (
    <div className="@container rounded bg-neutral-800 p-4">
      <ul className="space-y-1 text-sm text-gray-300">
        {kinds.map((k) => {
          const l = lists[k]!;
          return (
            <li key={k}>
              <button type="button" onClick={() => open(k)} className="font-bold text-amber-200 hover:underline">{LIST_NAME[k]}</button>: {l.items.filter((i) => has(i.id)).length} of {l.items.length} owned
              <span className="text-gray-400"> · {l.name}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {kinds.length === 2 && <Link href={stats(lists.prebis!.key, lists.bis!.key)} className="text-amber-300 hover:underline">Compare their stats</Link>}
        {kinds.map((k) => <Link key={k} href={stats("worn", lists[k]!.key)} className="text-amber-300 hover:underline">{name} now against {LIST_NAME[k]}</Link>)}
      </p>
      <table className="mt-3 w-full text-sm">
        <thead className="hidden text-left text-xs uppercase text-gray-400 @xl:table-header-group">
          <tr><th className="p-2">Slot</th><th className="p-2">Wearing</th><th className="p-2">Pre-BiS</th><th className="p-2">BiS</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slot} className="block border-t border-neutral-700 py-2 @xl:table-row @xl:py-0">
              <th scope="row" className="block text-left text-xs font-bold uppercase tracking-wide text-gray-400 @xl:table-cell @xl:w-28 @xl:p-2">{r.slot}</th>
              {([["Wearing", r.worn ? <span key="w" ><span style={{ color: r.worn.color ?? undefined }}>{r.worn.name}</span>{enchant(r.slot)}</span> : <span key="w" className="text-gray-500">Nothing</span>], ["Pre-BiS", cell(r.prebis, "prebis")], ["BiS", cell(r.bis, "bis")]] as const).map(([label, x]) => (
                <td key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] py-0.5 align-top @xl:table-cell @xl:p-2">
                  <span className="text-xs text-gray-400 @xl:hidden">{label}</span>
                  <span className="min-w-0 break-words">{x}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
