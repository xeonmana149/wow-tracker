// An account's own auctions (from Forever Gold), checked against the latest
// auction snapshot: still up or not, and how far behind the undercut ones are.

import { LADDER_LEVELS } from "./market";
import { marketHouses, readAuctionIndex } from "./marketCollector";
import type { UserFile } from "./marketUser";
import { AH_CUT, getMarket, itemBasics, rowFor } from "./marketView";
import { depthOf, withoutOwn, type Depth, type Mine } from "./undercut";

export type Status = "sold" | "gone" | "ended" | "undercut" | "tied" | "cheapest" | "unknown";
export type MyAuction = {
  char: string;
  house: number;
  at: number;
  snapT: number;
  id: number;
  item: ReturnType<typeof itemBasics>;
  qty: number;
  each: number;
  status: Status;
  cheapest: number; // not counting yours
  depth: Depth | null;
  matched: boolean;
};

const ORDER: Record<Status, number> = { undercut: 0, tied: 1, sold: 2, gone: 3, ended: 4, cheapest: 5, unknown: 6 };

export async function myAuctions(f: UserFile): Promise<MyAuction[]> {
  const now = Date.now() / 1000;
  const chars = Object.values(f.chars).flatMap((c) => (c.auctions?.list.length ? [{ c, t: c.auctions.t, list: c.auctions.list, house: c.house && marketHouses().includes(c.house) ? c.house : marketHouses()[0] }] : []));
  const markets = new Map(await Promise.all([...new Set(chars.map((x) => x.house))].map(async (h) => [h, { m: await getMarket(h), idx: await readAuctionIndex(h) }] as const)));

  const all = chars.flatMap(({ c, t, list, house }) => {
    const { m, idx } = markets.get(house)!;
    if (!m) return [];
    const snapNewer = (idx?.snapT ?? m.snapT) > t;
    // Do the game's auction ids line up with Blizzard's web data? If none
    // of this character's active auctions can be found, don't call them gone.
    const anyFound = list.some((a) => a.st === 0 && idx?.ids.has(a.id));
    return list.map((a) => {
      const inSnap = idx?.ids.get(a.id);
      // Exact price from the snapshot when we can find the auction;
      // otherwise the addon's buyout, treated as the price of one item
      // (and of the whole stack if that matches a listing better).
      let each = inSnap ? inSnap[0] : a.b;
      if (!inSnap && a.q > 1 && a.b > 0) {
        const perItem = Math.round(a.b / a.q);
        if ((m.ladder[a.item] ?? []).some(([p]) => p === perItem)) each = perItem;
      }
      const left = a.tl ? t + a.tl - now : null; // seconds
      const over: Status | null =
        a.st === 1 ? "sold" : inSnap ? null : snapNewer && anyFound ? "gone" : left !== null && left <= 0 ? "ended" : null;
      return { c, a, t, house, m, idx, inSnap, each, left, over };
    });
  });

  // Yours at each house, by item: your own cheaper ones aren't competition
  const own = new Map<string, Mine[]>();
  const key = (house: number, item: number) => `${house}|${item}`;
  for (const { house, a, inSnap, over } of all) {
    if (!over && inSnap) own.set(key(house, a.item), [...(own.get(key(house, a.item)) ?? []), { each: inSnap[0], qty: inSnap[1] }]);
  }

  return all
    .map(({ c, a, t, house, m, idx, inSnap, each, left, over }): MyAuction => {
      const others = withoutOwn(m.ladder[a.item] ?? [], own.get(key(house, a.item)) ?? []);
      let depth: Depth | null = null;
      if (!over && each) {
        const r = rowFor(m, a.item);
        depth = depthOf({ each, qty: a.q }, others, {
          perDay: r.perDay,
          rarely: r.speed === "rarely",
          known: r.speed !== null,
          vendor: r.vendorSure ? r.vendor : 0,
          hoursLeft: left === null ? null : Math.max(0, left / 3600),
          cost: a.cost ?? null,
          cut: AH_CUT,
        }, LADDER_LEVELS);
      }
      return {
        char: c.name,
        house,
        at: t,
        snapT: idx?.snapT ?? m.snapT,
        id: a.id,
        item: itemBasics(m, a.item),
        qty: a.q,
        each,
        status: over ?? (!each ? "unknown" : depth ? "undercut" : others.some(([p]) => p === each) ? "tied" : "cheapest"),
        cheapest: others[0]?.[0] ?? 0,
        depth,
        matched: Boolean(inSnap),
      };
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.item.name.localeCompare(b.item.name));
}
