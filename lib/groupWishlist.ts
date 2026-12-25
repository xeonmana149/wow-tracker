// Server-only. Everyone's shared wishlist together, by where each item comes
// from (2026-12-24, from the site review).
import { goalActions } from "./goals";
import type { GoalAction } from "./goalTypes";
import { cleanOwned } from "./ownedGear";
import { supabase } from "./supabase";
import { PRIORITIES, type Priority } from "./wishlistShare";

export type GroupWish = {
  id: string;
  who: { id: string; name: string; cls: string; owner: string | null };
  itemId: number | null;
  name: string;
  color: string | null;
  priority: Priority;
  note: string | null;
  action: GoalAction | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

export async function groupWishlist(): Promise<GroupWish[]> {
  const { data, error } = await supabase
    .from("character_wishlist")
    .select("id, item_id, item_name, priority, note, items(quality_color), characters!inner(id, name, class, faction, hidden, owned:pvp->owned, profiles!user_id(display_name), equipped_gear(item_id))")
    .eq("obtained", false)
    .eq("characters.hidden", false)
    .order("created_at")
    .limit(1000);
  if (error) throw new Error(error.message);
  type Char = { id: string; name: string; class: string; faction: string | null; owned: unknown; profiles: { display_name: string | null } | { display_name: string | null }[] | null; equipped_gear: { item_id: number | null }[] | null };
  const rows = (data ?? []).flatMap((r) => {
    const c = one(r.characters as unknown as Char | Char[]);
    // They have it already, so nobody needs to pass it on
    return !c || (r.item_id != null && (c.equipped_gear?.some((g) => g.item_id === r.item_id) || cleanOwned(c.owned).includes(r.item_id))) ? [] : [{ r, c }];
  });
  // Vendors and prices differ by faction
  const actions = new Map<string, Record<number, GoalAction>>();
  await Promise.all(
    [...new Set(rows.map(({ c }) => c.faction))].map(async (f) => {
      const ids = [...new Set(rows.filter(({ r, c }) => c.faction === f && r.item_id != null).map(({ r }) => r.item_id as number))];
      if (ids.length) actions.set(f ?? "", await goalActions(ids, f, null).catch(() => ({})));
    })
  );
  return rows
    .map(({ r, c }): GroupWish => ({
      id: r.id,
      who: { id: c.id, name: c.name, cls: c.class, owner: one(c.profiles)?.display_name ?? null },
      itemId: r.item_id,
      name: r.item_name,
      color: one(r.items as unknown as { quality_color: string | null } | null)?.quality_color ?? null,
      priority: PRIORITIES.includes(r.priority) ? r.priority : "Medium",
      note: r.note,
      action: r.item_id != null ? actions.get(c.faction ?? "")?.[r.item_id] ?? null : null,
    }))
    .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.name.localeCompare(b.name));
}
