// Farming trips (2026-12-24, from the site review): what each trip was
// really worth, and which places pay best. Pure sums shared by the server
// (lib/farmStore.ts) and the page. Money is in copper.
//
// Numbers that are never added together:
//   estimate  loot at auction or vendor prices plus coin
//   real      coin plus what the loot really sold for, less deposits, the
//             auction house's cut and what was spent at vendors
//             (lib/farmSales.ts; needs Forever Gold 1.12.22)
//   unsold    the estimate for loot they still have
// Both rates are for each hour spent farming: breaks and trips to town don't
// count. "In hand" is for older trips: coin and vendors only, whole trip.

import type { ItemReal, Real } from "./farmSales";
import { farmRate } from "./goldGoals";
import type { OpenTrip, Session } from "./marketUser";

export const FARM_GOALS = ["Gold", "Materials", "Profession skill", "Reputation", "Levelling"] as const;
export type FarmGoal = (typeof FARM_GOALS)[number];
export type TripTag = { route: string | null; goal: FarmGoal | null };
export const NO_TAG: TripTag = { route: null, goal: null };
export const MAX_ROUTE = 40;
// Under this a trip says too little to compare
export const MIN_SECS = 900;

export const tripKey = (s: Pick<Session, "t" | "who">) => `${s.t}|${s.who ?? ""}`;
export const farmSecs = (s: Pick<Session, "secs" | "act">) => Math.max(1, Math.min(s.act || s.secs, s.secs || 1));
export const perHour = (made: number, secs: number) => Math.round((made / Math.max(1, secs)) * 3600);
// Null on trips from before the addon sent it
export const inHand = (s: Session): number | null => (s.coin === undefined || s.sold === undefined ? null : s.coin + s.sold - (s.spent ?? 0));

export type Trip = Session & { key: string; tag: TripTag; real: Real | null };
export const routeOf = (t: Trip) => t.tag.route ?? t.name ?? null;

export type PlaceRate = {
  place: string;
  route: string | null;
  trips: number;
  counted: number; // long enough to compare
  secs: number; // farming time
  made: number;
  rate: number | null; // the middle trip's estimate an hour
  low: number | null;
  high: number | null;
  real: number | null; // really made an hour, over the trips that say
  realTrips: number;
  sold: number | null; // 0 to 1: how much of those trips' loot has sold
  unsold: number; // estimate for what they still have from them
  wait: number | null; // usual seconds from trip to auction sale
};

// How much the same place varies from trip to trip. Under three it can't be told.
export function steady(p: Pick<PlaceRate, "counted" | "low" | "high" | "rate">): "Steady" | "Varies" | "Hit and miss" | null {
  if (p.counted < 3 || !p.rate || p.low === null || p.high === null) return null;
  const spread = (p.high - p.low) / p.rate;
  return spread <= 0.5 ? "Steady" : spread <= 1.2 ? "Varies" : "Hit and miss";
}

// One row for each place and route. Places with two or more trips to go by
// come first, best first: one good trip proves nothing.
export function byPlace(trips: Trip[]): PlaceRate[] {
  const groups = new Map<string, Trip[]>();
  for (const t of trips) {
    const k = `${t.zone || "Unknown"}|${(routeOf(t) ?? "").toLowerCase()}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return [...groups.values()]
    .map((list): PlaceRate => {
      const good = list.filter((t) => farmSecs(t) >= MIN_SECS);
      const rates = good.map((t) => perHour(t.v, farmSecs(t)));
      const done = good.flatMap((t) => (t.real ? [{ ...t.real, secs: farmSecs(t), est: Math.max(0, t.v - (t.coin ?? 0)) }] : []));
      const sum = (f: (d: (typeof done)[number]) => number) => done.reduce((n, d) => n + f(d), 0);
      const waited = done.filter((d) => d.wait !== null);
      return {
        place: list[0].zone || "Unknown",
        route: routeOf(list[0]),
        trips: list.length,
        counted: good.length,
        secs: list.reduce((n, t) => n + farmSecs(t), 0),
        made: list.reduce((n, t) => n + t.v, 0),
        rate: farmRate(good)?.perHour ?? null,
        low: rates.length ? Math.min(...rates) : null,
        high: rates.length ? Math.max(...rates) : null,
        real: done.length ? perHour(sum((d) => d.made), sum((d) => d.secs)) : null,
        realTrips: done.length,
        sold: done.length ? (sum((d) => d.est) ? sum((d) => d.est * d.sold) / sum((d) => d.est) : 1) : null,
        unsold: sum((d) => d.unsold),
        wait: waited.length ? Math.round(waited.reduce((n, d) => n + d.wait!, 0) / waited.length) : null,
      };
    })
    .sort((a, b) => Number(b.counted >= 2) - Number(a.counted >= 2) || (b.rate ?? -1) - (a.rate ?? -1) || a.place.localeCompare(b.place));
}

export type FriendPlace = { player: string; place: string; route: string | null; trips: number; rate: number };
export type FarmItem = { id: number; name: string; color: string; icon: string | null };
export type FarmView = {
  setup: boolean; // Forever Gold has sent something from this account
  trips: Trip[];
  open: OpenTrip[];
  places: PlaceRate[];
  items: Record<number, FarmItem>;
  sales: ItemReal[]; // the loot worth most, and what it really sold for
  share: boolean;
  friends: FriendPlace[];
};

export type FarmChange = { do: "share"; on: boolean } | { do: "tag"; key: string; route: string; goal: string } | { do: "remove"; key: string };
export function cleanChange(raw: unknown): FarmChange | null {
  const c = raw as Record<string, unknown> | null;
  if (!c || typeof c !== "object") return null;
  if (c.do === "share") return typeof c.on === "boolean" ? { do: "share", on: c.on } : null;
  if (typeof c.key !== "string" || !c.key || c.key.length > 90) return null;
  if (c.do === "remove") return { do: "remove", key: c.key };
  if (c.do !== "tag" || typeof c.route !== "string" || typeof c.goal !== "string" || c.route.trim().length > MAX_ROUTE) return null;
  if (c.goal && !FARM_GOALS.includes(c.goal as FarmGoal)) return null;
  return { do: "tag", key: c.key, route: c.route.trim(), goal: c.goal };
}
