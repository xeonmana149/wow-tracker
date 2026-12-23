"use client";

import { useState } from "react";
import { supabase } from "../../../lib/supabase";
import type { GoalAction } from "../../../lib/goalTypes";
import { PRIORITIES, WISHLIST_CHANGED, sameWish, suggestedNote, suggestedPriority, type Priority } from "../../../lib/wishlistShare";

export type MissingGoal = { itemId: number; name: string; color: string | null; slot: string };
type Pick = { on: boolean; priority: Priority; note: string };
type Wish = { item_id: number | null; item_name: string; obtained: boolean };

// Copies missing Pre-BiS items to the group wishlist. Nothing is shared
// until the owner has seen the list and pressed the button.
export default function ShareGoals({ characterId, missing, actions }: { characterId: string; missing: MissingGoal[]; actions: Record<number, GoalAction> }) {
  const [open, setOpen] = useState(false);
  const [wishes, setWishes] = useState<Wish[] | null>(null);
  const [picks, setPicks] = useState<Record<number, Partial<Pick>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  // One row per item, whichever slots want it
  const items = missing.filter((m, i) => missing.findIndex((x) => x.itemId === m.itemId) === i);
  const pickOf = (id: number): Pick => ({ on: true, priority: suggestedPriority(actions[id]), note: suggestedNote(actions[id]), ...picks[id] });
  const change = (id: number, p: Partial<Pick>) => setPicks((all) => ({ ...all, [id]: { ...all[id], ...p } }));
  const shared = (m: MissingGoal, list = wishes) => list?.find((w) => sameWish(w, m.itemId, m.name));
  const fresh = items.filter((m) => !shared(m));
  const chosen = fresh.filter((m) => pickOf(m.itemId).on);

  async function read(): Promise<Wish[]> {
    const { data, error } = await supabase.from("character_wishlist").select("item_id, item_name, obtained").eq("character_id", characterId);
    if (error) throw new Error(error.message);
    return (data ?? []) as Wish[];
  }

  async function toggle() {
    setMessage(null);
    if (open) return setOpen(false);
    setOpen(true);
    try {
      setWishes(await read());
    } catch (e) {
      setMessage({ text: `Couldn't read your wishlist: ${e instanceof Error ? e.message : e}`, bad: true });
    }
  }

  async function share() {
    setBusy(true);
    setMessage(null);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("You need to be logged in.");
      // Read again: another tab may have shared some of these since
      const now = await read();
      const rows = chosen
        .filter((m) => !shared(m, now))
        .map((m) => {
          const p = pickOf(m.itemId);
          return { character_id: characterId, user_id: data.user.id, item_id: m.itemId, item_name: m.name, priority: p.priority, note: p.note.trim().slice(0, 200) || null };
        });
      if (rows.length) {
        const { error } = await supabase.from("character_wishlist").insert(rows);
        if (error) throw new Error(error.message);
      }
      setWishes(await read());
      setPicks({});
      window.dispatchEvent(new Event(WISHLIST_CHANGED));
      setMessage({ text: rows.length ? `Shared ${rows.length} ${rows.length === 1 ? "item" : "items"} with the group.` : "Those were already shared." });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), bad: true });
    }
    setBusy(false);
  }

  if (!items.length) return null;
  return (
    <div className="mt-2 rounded border border-neutral-700 bg-neutral-900/60 p-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-gray-300">{items.length} {items.length === 1 ? "item" : "items"} on this list still to get</span>
        <button type="button" onClick={toggle} aria-expanded={open} className="tab-btn px-2.5 py-1">
          {open ? "Close" : "Share missing with the group"}
        </button>
      </div>
      {open && wishes && (
        <div className="mt-2">
          <p className="text-gray-400">Choose what to share. The wishlist shows on your character, on Friends and on the Group Wishlist, and anyone who opens the site can see it. Items you leave out aren&apos;t added.</p>
          {fresh.length > 0 && (
            <ul className="mt-2 divide-y divide-neutral-800">
              {fresh.map((m) => {
                const p = pickOf(m.itemId);
                return (
                  <li key={m.itemId} className="flex flex-wrap items-center gap-2 py-1.5">
                    <label className="flex min-w-[11rem] flex-1 cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={p.on} onChange={(e) => change(m.itemId, { on: e.target.checked })} className="h-4 w-4 shrink-0 accent-green-600" />
                      <span className="min-w-0">
                        <span className="block font-semibold" style={{ color: m.color ?? undefined }}>{m.name}</span>
                        <span className="text-gray-500">{m.slot}</span>
                      </span>
                    </label>
                    <select value={p.priority} disabled={!p.on} onChange={(e) => change(m.itemId, { priority: e.target.value as Priority })} aria-label={`Priority for ${m.name}`} className="rounded border border-neutral-600 bg-neutral-900 px-1.5 py-1 disabled:opacity-40">
                      {PRIORITIES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                    <input value={p.note} disabled={!p.on} maxLength={200} onChange={(e) => change(m.itemId, { note: e.target.value })} aria-label={`Note for ${m.name}`} placeholder="Note (optional)" className="min-w-[10rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1 disabled:opacity-40" />
                  </li>
                );
              })}
            </ul>
          )}
          {items.length > fresh.length && (
            <p className="mt-2 text-gray-400">
              Already on your wishlist: {items.filter((m) => shared(m)).map((m) => m.name + (shared(m)!.obtained ? " (ticked as got)" : "")).join(", ")}
            </p>
          )}
          {fresh.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy || !chosen.length} onClick={share} className="rounded bg-blue-600 px-3 py-1.5 text-white disabled:opacity-50">
                {busy ? "Sharing..." : `Share ${chosen.length} ${chosen.length === 1 ? "item" : "items"}`}
              </button>
              <button type="button" onClick={() => setPicks((all) => Object.fromEntries(fresh.map((m) => [m.itemId, { ...all[m.itemId], on: !chosen.length }])))} className="text-gray-400 hover:underline">
                {chosen.length ? "Untick all" : "Tick all"}
              </button>
            </div>
          )}
        </div>
      )}
      {message && <p role="status" className={`mt-2 ${message.bad ? "text-red-400" : "text-emerald-300"}`}>{message.text}</p>}
    </div>
  );
}
