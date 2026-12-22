// Server only. An item found by its exact name on Wowhead's WoW Forever
// site (2026-12-22): new raid items drop before the site's items table has
// them, so their Activity posts had no link, icon or tooltip.

export type WowheadItem = { id: number; name: string; icon: string | null; quality: number | null };

type Hit = { type?: number; id?: number; name?: string; icon?: string; quality?: number };
const ITEM = 3; // Wowhead's type number for items

// null = Wowhead answered and has no item by that name; throws if it didn't answer.
export async function wowheadItemByName(name: string): Promise<WowheadItem | null> {
  const res = await fetch(`https://www.wowhead.com/forever/search/suggestions-template?q=${encodeURIComponent(name)}`, {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`wowhead search ${res.status}`);
  const j = (await res.json()) as { results?: Hit[] };
  const want = name.toLowerCase();
  const hit = (j.results ?? []).find((r) => r.type === ITEM && r.id && r.name?.toLowerCase() === want);
  return hit?.id ? { id: hit.id, name, icon: hit.icon ?? null, quality: hit.quality ?? null } : null;
}
