// Server-only. Gear as WoW Forever has it now, from Wowhead's Forever
// tooltips (they match what the addon reads in game line for line). Shares
// its cached download with lib/itemSources.ts. Null when there's no answer
// or no such item: never guessed from the items table.

import "server-only";
import { gearItem, type GearItem } from "./gearItem";
import { wowIconUrl } from "./icons";
import { tooltipLines } from "./wowheadTooltip";

const WEEK = 7 * 24 * 3600;
const COLORS = ["#9d9d9d", "#ffffff", "#1eff00", "#0070dd", "#a335ee", "#ff8000"];

async function one(id: number): Promise<GearItem | null> {
  try {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { next: { revalidate: WEEK }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const t = (await res.json()) as { name?: string; quality?: number; icon?: string; tooltip?: string };
    if (!t.name || !t.tooltip) return null;
    return gearItem(id, t.name, COLORS[t.quality ?? 1] ?? "#ffffff", t.icon ? wowIconUrl(t.icon) : null, tooltipLines(t.tooltip).lines);
  } catch {
    return null;
  }
}

export async function foreverGear(ids: number[]): Promise<Map<number, GearItem>> {
  const out = new Map<number, GearItem>();
  const all = [...new Set(ids)];
  for (let i = 0; i < all.length; i += 12)
    for (const g of await Promise.all(all.slice(i, i + 12).map(one))) if (g) out.set(g.id, g);
  return out;
}
