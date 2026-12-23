// How far behind an undercut auction is, and whether relisting could pay
// (2026-12-24, from the site review). It never says to cancel: it says how
// many cheaper ones there are, how fast they sell and what relisting costs.

import type { LadderRow } from "./market";

export type Verdict =
  | "wait" // the cheaper ones should sell before this runs out
  | "behind" // they probably won't
  | "slow" // it hardly sells at any price
  | "costly" // relisting at today's price wouldn't earn back its cost
  | "vendor" // a vendor pays at least as much
  | "unsure"; // not enough sales seen

export type Depth = {
  qty: number; // cheaper ones ahead, not counting yours
  auctions: number;
  more: boolean; // the price list was cut off, so there are more
  cheapest: number;
  gap: number; // copper each, against the cheapest
  gapPct: number; // of your price
  perDay: number; // sold a day, an upper estimate
  daysToClear: number | null;
  hoursLeft: number | null;
  relist: number; // what it would bring in at the cheapest price, after the cut
  cost: number | null; // lost by cancelling: the deposit and any fee
  verdict: Verdict;
};

export type Mine = { each: number; qty: number };
export type Facts = { perDay: number; rarely: boolean; known: boolean; vendor: number; hoursLeft: number | null; cost: number | null; cut: number };

// The listings without your own ones (each: [price, how many])
export function withoutOwn(ladder: LadderRow[], own: Mine[]): LadderRow[] {
  return ladder
    .map(([p, q, n]): LadderRow => {
      const same = own.filter((o) => o.each === p);
      return [p, q - same.reduce((s, o) => s + o.qty, 0), n - same.length];
    })
    .filter(([p, q, n]) => p > 0 && q > 0 && n > 0);
}

// Sales are upper estimates (a cancelled auction looks like a sale), so only
// half of them are counted on
const TRUST = 0.5;

// Null when nobody else is cheaper
export function depthOf(mine: Mine, others: LadderRow[], f: Facts, levels: number): Depth | null {
  const ahead = others.filter(([p]) => p < mine.each);
  if (!ahead.length) return null;
  const qty = ahead.reduce((s, [, q]) => s + q, 0);
  const cheapest = ahead[0][0];
  const gap = mine.each - cheapest;
  const daysToClear = f.perDay > 0 ? qty / (f.perDay * TRUST) : null;
  const relist = Math.floor(cheapest * mine.qty * (1 - f.cut));
  const vendor = f.vendor * mine.qty;
  const inTime = daysToClear !== null && f.hoursLeft !== null && daysToClear * 24 <= f.hoursLeft;
  let verdict: Verdict;
  if (f.vendor > 0 && vendor >= relist) verdict = "vendor";
  else if (f.known && !f.rarely && inTime) verdict = "wait";
  else if (f.cost !== null && f.cost >= relist - vendor) verdict = "costly";
  else if (!f.known) verdict = "unsure";
  else if (f.rarely || f.perDay < 0.5) verdict = "slow";
  else verdict = f.hoursLeft === null ? "unsure" : "behind";
  return {
    qty,
    auctions: ahead.reduce((s, [, , n]) => s + n, 0),
    more: ahead.length === others.length && others.length >= levels - 1,
    cheapest,
    gap,
    gapPct: Math.round((gap / mine.each) * 1000) / 10,
    perDay: f.perDay,
    daysToClear,
    hoursLeft: f.hoursLeft,
    relist,
    cost: f.cost,
    verdict,
  };
}
