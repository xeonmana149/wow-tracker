// Stratholme's two sides (2026-12-22, "can we seperate strat into live and
// undead and full runs, final boss for each coutns as either undead or
// live"). Both sides are one map (329), so the combat log calls every run
// "Stratholme"; which bosses died says which side it was. Worked out when a
// run is read (lib/runs.ts), never stored, so older runs are split too.
//
// Baron Rivendare killed: Undead. Balnazzar killed: Live. Both: Full. A run
// that killed neither goes to the side it pulled more bosses on, and isn't
// a clear. The names' keys match Wowhead's stratholme-live-side and
// stratholme-undead-side guides (lib/foreverDungeons.ts).

type Pull = { name: string; kill?: boolean };

const STRAT = "Stratholme";
export const STRAT_LIVE = "Stratholme (Live)";
export const STRAT_UNDEAD = "Stratholme (Undead)";
export const STRAT_FULL = "Stratholme (Full)";
const WINGS = new Set([STRAT_LIVE, STRAT_UNDEAD, STRAT_FULL]);

const LIVE_FINAL = /balnazzar/i;
const UNDEAD_FINAL = /rivendare/i;
const LIVE = /ezra grimm|skul|forresten|unforgiven|malown|timmy|malor|crimson hammersmith|willey|galford|dathrohan|balnazzar|jarien|sothos/i;
const UNDEAD = /stonespine|nerub'?enkan|black guard|anastari|maleki|barthilas|ramstein|rivendare/i;

export const isWing = (instance: string) => WINGS.has(instance);

// The dungeon a side belongs to ("Stratholme (Live)" -> "Stratholme"); any
// other name comes back as it is
export const wholePlace = (instance: string) => (WINGS.has(instance) ? STRAT : instance);

// The name to file a run under, from the bosses it pulled
export function wingName(instance: string, bosses: Pull[] | null | undefined): string {
  if (wholePlace(instance) !== STRAT) return instance;
  const pulls = bosses ?? [];
  const live = pulls.some((b) => b.kill && LIVE_FINAL.test(b.name));
  const undead = pulls.some((b) => b.kill && UNDEAD_FINAL.test(b.name));
  if (live && undead) return STRAT_FULL;
  if (live) return STRAT_LIVE;
  if (undead) return STRAT_UNDEAD;
  const l = pulls.filter((b) => LIVE.test(b.name)).length;
  const u = pulls.filter((b) => UNDEAD.test(b.name)).length;
  if (l === u) return STRAT;
  return l > u ? STRAT_LIVE : STRAT_UNDEAD;
}

// Whether a run of a side killed its final boss. Null for places that
// aren't split, where "cleared" goes by the boss list instead.
export function wingCleared(instance: string, bosses: Pull[] | null | undefined): boolean | null {
  if (!WINGS.has(instance)) return null;
  return (bosses ?? []).some((b) => b.kill && (LIVE_FINAL.test(b.name) || UNDEAD_FINAL.test(b.name)));
}
