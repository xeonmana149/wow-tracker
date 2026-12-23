// Sharing missing Pre-BiS items to the group wishlist (2026-12-24, from the
// site review). Pure, shared by the Pre-BiS card and the wishlist page.
import type { GoalAction } from "./goalTypes";

export type Priority = "High" | "Medium" | "Low";
export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];
export const PRIORITY_STYLE: Record<Priority, string> = {
  High: "bg-red-500/20 text-red-300",
  Medium: "bg-amber-500/20 text-amber-300",
  Low: "bg-neutral-600/40 text-gray-300",
};
export const WISHLIST_CHANGED = "wishlist-changed";

// Only a starting point, and the panel lets you change it: a boss drop is
// what the group can pass on, crafting is what a friend can do, the rest
// you can get alone.
export function suggestedPriority(a: GoalAction | undefined): Priority {
  if (a?.at?.boss) return "High";
  if (a?.craft || a?.at) return "Medium";
  return "Low";
}

export function suggestedNote(a: GoalAction | undefined): string {
  if (a?.at?.boss) return `${a.at.boss}, ${a.at.place}`;
  if (a?.at?.quest) return `Quest: ${a.at.quest}, ${a.at.place}`;
  if (a?.vendor) return `${a.vendor.name}, ${a.vendor.zone}`;
  if (a?.craft) return a.craft.prof;
  return "";
}

type Row = { item_id?: number | null; item_name: string };
// The same item, also when it was typed in by hand without its id
export const sameWish = (row: Row, itemId: number, name: string) =>
  row.item_id != null ? row.item_id === itemId : row.item_name.trim().toLowerCase() === name.trim().toLowerCase();
