"use client";

// Named gear loadouts (2026-12-10, "make the pre-bis like loadouts I can
// make ... save as pre-bis or bis, allow a name to be set"). Table:
// sql/gear-loadouts.sql. The Pre-BiS card's list (character_prebis) is the
// one in use; a loadout is a saved copy that can be loaded into it.
// Used by the Pre-BiS card (app/character/[id]/LoadoutBar.tsx) and the
// Raids board's player dropdowns (app/runs/RaidPlayer.tsx).

import { supabase } from "./supabase";
import { GEAR_SLOTS, sameKindSlots } from "./bisSlots";

export type LoadoutKind = "prebis" | "bis";
export type LoadoutItem = { slot: string; id: number; name?: string; icon?: string | null; quality?: string | null };
export type Loadout = {
  id: string;
  character_id: string;
  name: string;
  kind: LoadoutKind;
  items: LoadoutItem[];
  source: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export const KIND_LABEL: Record<LoadoutKind, string> = { prebis: "Pre-BiS", bis: "BiS" };
const COLUMNS = "id, character_id, name, kind, items, source, active, created_at, updated_at";

// Postgres / PostgREST answers when the table isn't there yet
export function missingTable(message: string | undefined) {
  return !!message && /gear_loadouts/.test(message) && /(does not exist|schema cache|not find)/i.test(message);
}
export const NEEDS_SQL = "Loadouts need a one-time database update (sql/gear-loadouts.sql).";

export async function listLoadouts(characterId: string): Promise<{ list: Loadout[]; error?: string }> {
  const { data, error } = await supabase.from("gear_loadouts").select(COLUMNS).eq("character_id", characterId).order("created_at");
  if (error) return { list: [], error: missingTable(error.message) ? NEEDS_SQL : error.message };
  return { list: (data ?? []) as Loadout[] };
}

export async function saveLoadout(args: {
  characterId: string;
  name: string;
  kind: LoadoutKind;
  items: LoadoutItem[];
  source?: string | null;
}): Promise<{ loadout?: Loadout; error?: string }> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return { error: "You need to be logged in." };
  const { data, error } = await supabase
    .from("gear_loadouts")
    .insert({
      character_id: args.characterId,
      user_id: u.user.id,
      name: args.name.trim().slice(0, 60) || "Loadout",
      kind: args.kind,
      items: args.items,
      source: args.source ?? null,
    })
    .select(COLUMNS)
    .single();
  if (error) return { error: missingTable(error.message) ? NEEDS_SQL : error.message };
  return { loadout: data as Loadout };
}

export async function updateLoadout(id: string, patch: Partial<Pick<Loadout, "name" | "kind" | "items">>): Promise<string | null> {
  const { error } = await supabase
    .from("gear_loadouts")
    .update({ ...patch, ...(patch.name != null ? { name: patch.name.trim().slice(0, 60) || "Loadout" } : {}), updated_at: new Date().toISOString() })
    .eq("id", id);
  return error ? error.message : null;
}

export async function deleteLoadout(id: string): Promise<string | null> {
  const { error } = await supabase.from("gear_loadouts").delete().eq("id", id);
  return error ? error.message : null;
}

// The character's Pre-BiS list as loadout items (slot, item id)
export async function currentItems(characterId: string): Promise<{ items: LoadoutItem[]; error?: string }> {
  const { data, error } = await supabase
    .from("character_prebis")
    .select("item_id, slot, items(name, icon_name, quality_color)")
    .eq("character_id", characterId)
    .order("created_at");
  if (error) return { items: [], error: error.message };
  return {
    items: (data ?? [])
      .map((r) => {
        const it = (Array.isArray(r.items) ? r.items[0] : r.items) as { name?: string; icon_name?: string | null; quality_color?: string | null } | null;
        return { slot: (r.slot as string | null) ?? "", id: r.item_id as number, name: it?.name, icon: it?.icon_name ?? null, quality: it?.quality_color ?? null };
      }),
  };
}

const sameItems = (a: LoadoutItem[], b: LoadoutItem[]) => {
  const key = (l: LoadoutItem[]) => l.map((i) => `${i.slot}:${i.id}`).sort().join();
  return key(a) === key(b);
};

// Makes sure the list in use is saved somewhere before another replaces it.
// "update" writes its edits to the loadout it came from (switching between
// your own two lists); "copy" leaves that loadout alone and saves a new one.
async function keepCurrent(characterId: string, edited: "copy" | "update"): Promise<{ kept?: string; error?: string }> {
  const [cur, saved] = await Promise.all([currentItems(characterId), listLoadouts(characterId)]);
  if (cur.error || saved.error) return { error: cur.error ?? saved.error };
  if (!cur.items.length) return {};
  const active = saved.list.find((l) => l.active);
  const kind = active?.kind ?? "prebis";
  if (saved.list.some((l) => l.kind === kind && sameItems(l.items, cur.items))) return {};
  if (active && edited === "update") {
    const error = await updateLoadout(active.id, { items: cur.items });
    return error ? { error } : { kept: active.name };
  }
  const name = active ? `${active.name.slice(0, 50)} (edited)` : `My ${KIND_LABEL[kind]}`;
  const r = await saveLoadout({ characterId, name, kind, items: cur.items, source: "Kept when another list was loaded" });
  return r.error ? { error: r.error } : { kept: name };
}

// Puts a loadout's items into the character's Pre-BiS list, replacing it,
// and marks the loadout as the one in use. The list it replaces is saved
// first, unless it's the same loadout going back to how it was saved, and
// put back if the new one can't be written. Items the site doesn't have
// (character_prebis needs them in `items`) are skipped and counted.
export async function loadIntoPrebis(
  characterId: string,
  loadout: Pick<Loadout, "id" | "items" | "active">,
  edited: "copy" | "update" = "copy"
): Promise<{ put: number; skipped: number; kept?: string; error?: string }> {
  const fail = (error: string) => ({ put: 0, skipped: 0, error });
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return fail("You need to be logged in.");
  const userId = u.user.id;
  const wanted = loadout.items.filter((i) => !i.slot || (GEAR_SLOTS as readonly string[]).includes(i.slot));
  const [{ data: known, error: kErr }, { data: before, error: bErr }] = await Promise.all([
    supabase.from("items").select("id").in("id", wanted.map((w) => w.id)),
    supabase.from("character_prebis").select("item_id, slot").eq("character_id", characterId).order("created_at"),
  ]);
  if (kErr || bErr) return fail((kErr ?? bErr)!.message);
  const have = new Set((known ?? []).map((k) => k.id as number));
  const seen = new Set<number>();
  const put = wanted.filter((w) => have.has(w.id) && !seen.has(w.id) && seen.add(w.id));
  if (!put.length) return fail("None of that list's items are on the site yet, so nothing was changed.");
  let kept: string | undefined;
  if (!loadout.active) {
    const k = await keepCurrent(characterId, edited);
    if (k.error) return fail(`Nothing was changed, because the list in use couldn't be saved first: ${k.error}`);
    kept = k.kept;
  }
  const rows = (l: { item_id: number; slot: string | null }[]) => l.map((r) => ({ character_id: characterId, user_id: userId, item_id: r.item_id, slot: r.slot }));
  // Clear every gear slot (and any loose picks) first
  const { error: dErr } = await supabase.from("character_prebis").delete().eq("character_id", characterId);
  if (dErr) return fail(dErr.message);
  const { error } = await supabase.from("character_prebis").insert(rows(put.map((p) => ({ item_id: p.id, slot: p.slot || null }))));
  // Which kind of list is in use comes from the loadout marked active
  const wrong = error?.message ?? (await setActive(characterId, loadout.id));
  if (wrong) {
    await supabase.from("character_prebis").delete().eq("character_id", characterId);
    const { error: back } = before?.length ? await supabase.from("character_prebis").insert(rows(before)) : { error: null };
    return fail(back ? `${wrong}. Your list couldn't be put back either (${back.message}); it's saved under Loadouts.` : `${wrong}. Your list is as it was.`);
  }
  return { put: put.length, skipped: wanted.filter((w) => !have.has(w.id)).length, kept };
}

// Marks one loadout as the one in the Pre-BiS list (null: none). The new
// one is marked first, so a failure in between never leaves none marked.
export async function setActive(characterId: string, id: string | null): Promise<string | null> {
  if (id) {
    const { error } = await supabase.from("gear_loadouts").update({ active: true }).eq("id", id);
    if (error) return error.message;
  }
  const off = supabase.from("gear_loadouts").update({ active: false }).eq("character_id", characterId);
  const { error } = await (id ? off.neq("id", id) : off);
  if (!error) return null;
  if (id) await supabase.from("gear_loadouts").update({ active: false }).eq("id", id);
  return error.message;
}

// Two rings or trinkets on one slot name go to both slots of that kind
export function normalizeSlots(items: LoadoutItem[]): LoadoutItem[] {
  const used = new Set<string>();
  return items.map((i) => {
    const slot = sameKindSlots(i.slot).find((s) => !used.has(s)) ?? i.slot;
    used.add(slot);
    return { ...i, slot };
  });
}
