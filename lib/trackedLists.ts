import "server-only";
import { cookies } from "next/headers";
import { chooseList, guideList, kindInUse, type SavedList } from "./bis";
import type { ListKind } from "./bisSlots";
import { asKind, LIST_COOKIE } from "./listCookie";
import { supabase } from "./supabase";

// The Pre-BiS and BiS list of any character: their own if they have one,
// else a guide's for their spec at level 60 (the rules are in lib/bis.ts).
// Everything that tracks a list goes through here, so they all agree.
export type TrackedItem = { slot: string; id: number; name: string; color: string | null; icon: number | null; iconName: string | null };
export type TrackedList = {
  kind: ListKind;
  name: string;
  suggested: boolean; // a guide's, not their own
  editable: boolean; // the list on the Pre-BiS card (character_prebis)
  key: string; // what the compare page calls it
  url: string | null;
  updated: string | null;
  note: string | null;
  items: TrackedItem[];
};

type Item = { name: string; quality_color: string | null; icon: number | null; icon_name: string | null };
export type ListRow = {
  class: string;
  level: number;
  main_spec: string | null;
  character_talents: { slot: number | null; tree: string; rank: number }[] | null;
  character_prebis: { slot: string | null; item_id: number; items: Item | Item[] | null }[] | null;
  gear_loadouts: (Omit<SavedList, "items"> & { id: string; updated_at: string; items: { slot: string; id: number; name?: string; icon?: string | null; quality?: string | null }[] | null })[] | null;
};
export const LIST_COLUMNS = "class, level, main_spec, character_talents(slot, tree, rank), character_prebis(slot, item_id, items(name, quality_color, icon, icon_name)), gear_loadouts(id, name, kind, items, active, updated_at)";

export const listKind = async (): Promise<ListKind> => asKind((await cookies()).get(LIST_COOKIE)?.value);

const hex = (c: string | null | undefined) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace("#", "")}` : null);

export function listOf(c: ListRow, kind: ListKind): TrackedList | null {
  const points: Record<string, number> = {};
  for (const t of c.character_talents ?? []) if ((t.slot ?? 1) === 1) points[t.tree] = (points[t.tree] ?? 0) + t.rank;
  const own = c.character_prebis ?? [];
  const saved = [...(c.gear_loadouts ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map((l) => ({ ...l, items: l.items ?? [] }));
  const got = chooseList(kind, own.map((p) => ({ slot: p.slot ?? "", id: p.item_id })), saved, c.level >= 60 ? guideList(c.class, c.main_spec, points, kind) : null);
  if (!got) return null;
  const editable = !got.suggested && own.length > 0 && kindInUse(saved) === kind;
  const base = { kind, name: got.name, suggested: got.suggested, editable, url: got.set?.url ?? null, updated: got.set?.updated ?? null, note: got.set?.note ?? null };
  if (editable)
    return {
      ...base, key: "prebis",
      items: own.map((p) => {
        const it = Array.isArray(p.items) ? p.items[0] : p.items;
        return { slot: p.slot ?? "", id: p.item_id, name: it?.name ?? `Item ${p.item_id}`, color: hex(it?.quality_color), icon: it?.icon ?? null, iconName: it?.icon_name ?? null };
      }),
    };
  if (got.set)
    return { ...base, key: `s-${got.set.id}`, items: got.set.slots.map((s) => ({ slot: s.slot, id: s.pick.id, name: s.pick.name, color: hex(s.pick.color), icon: null, iconName: s.pick.icon })) };
  const l = saved.find((x) => x.kind === kind && !x.active && x.items.length)!;
  return { ...base, key: `l-${l.id}`, items: l.items.map((i) => ({ slot: i.slot, id: i.id, name: i.name ?? `Item ${i.id}`, color: hex(i.quality), icon: null, iconName: i.icon && !/^https?:/.test(i.icon) ? i.icon : null })) };
}

export async function listsOf(ids: string[], kind: ListKind): Promise<Map<string, TrackedList>> {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("characters").select(`id, ${LIST_COLUMNS}`).in("id", ids);
  if (error) throw new Error(error.message);
  return new Map((data as unknown as (ListRow & { id: string })[]).flatMap((c) => { const l = listOf(c, kind); return l ? [[c.id, l] as const] : []; }));
}
