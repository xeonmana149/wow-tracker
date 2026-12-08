import data from "./bisLists.json";
import type { BisSlot, BisSpec } from "./bisSlots";
export type { BisItem, BisSlot, BisSpec } from "./bisSlots";

// The level-60 pre-BiS lists from classicwowforever.com (imported by
// scripts/import-bis-lists.mjs), used as the base of each character's
// Pre-BiS card (2026-12-08). The character's own Pre-BiS picks replace the
// list's pick for that slot.

type Raw = { source: string; fetched: string; specs: Record<string, { title: string; url: string; slots: BisSlot[] }> };
const RAW = data as Raw;
export const BIS_SOURCE = RAW.source;

const slug = (s: string) => s.toLowerCase().trim().replace(/\s+/g, "-");

// Every list for a class, e.g. "Shaman" -> Elemental, Enhancement, Restoration
export function bisListsForClass(cls: string | null | undefined): BisSpec[] {
  if (!cls) return [];
  const suffix = `-${slug(cls)}`;
  return Object.entries(RAW.specs)
    .filter(([key]) => key.endsWith(suffix))
    .map(([key, v]) => ({
      key,
      spec: key
        .slice(0, -suffix.length)
        .split("-")
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(" "),
      ...v,
    }));
}

// Which of the class's lists to start on: the main spec when it's set,
// else the talent tree with the most points
export function defaultBisKey(
  cls: string | null | undefined,
  mainSpec: string | null | undefined,
  talentPoints: Record<string, number> = {}
): string | null {
  const lists = bisListsForClass(cls);
  if (!lists.length) return null;
  const byName = (name: string | null | undefined) => (name ? lists.find((l) => l.spec.toLowerCase() === name.toLowerCase().trim()) : undefined);
  const top = Object.entries(talentPoints).sort((a, b) => b[1] - a[1])[0];
  return (byName(mainSpec) ?? (top && top[1] > 0 ? byName(top[0]) : undefined) ?? lists[0]).key;
}
