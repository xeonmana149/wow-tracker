// Dungeons that are one map but two different runs. The combat log names the
// whole map, so which bosses died says which half it was. Worked out when a
// run is read (lib/runs.ts), never stored, so older runs are split too.
//
// - Stratholme (map 329): Live ends at Balnazzar, Undead at Baron Rivendare
//   (2026-12-22, "can we seperate strat into live and undead and full runs").
// - Blackrock Spire (map 229): Lower ends at Overlord Wyrmthalak, Upper at
//   General Drakkisath (2026-12-22, "you need to seperate upper and lower
//   blackrock spire too").
//
// Both final bosses killed: Full. A run that killed neither goes to the half
// it pulled more bosses in, and isn't a clear. The halves' names match
// Wowhead's guide names (lib/foreverDungeons.ts).

type Pull = { name: string; kill?: boolean };
type Half = { name: string; final: RegExp; bosses: RegExp };
type Split = { whole: string; full: string; halves: [Half, Half] };

const SPLITS: Split[] = [
  {
    whole: "Stratholme",
    full: "Stratholme (Full)",
    halves: [
      {
        name: "Stratholme (Live)",
        final: /balnazzar/i,
        bosses: /ezra grimm|skul|forresten|unforgiven|malown|timmy|malor|crimson hammersmith|willey|galford|dathrohan|balnazzar|jarien|sothos/i,
      },
      {
        name: "Stratholme (Undead)",
        final: /rivendare/i,
        bosses: /stonespine|nerub'?enkan|black guard|anastari|maleki|barthilas|ramstein|rivendare/i,
      },
    ],
  },
  {
    whole: "Blackrock Spire",
    full: "Blackrock Spire (Full)",
    halves: [
      {
        name: "Lower Blackrock Spire",
        final: /wyrmthalak/i,
        bosses: /omokk|vosh'?gajin|voone|smolderweb|urok|zigris|halycon|gizrul|wyrmthalak|spirestone|bashguud|grimaxe|crystal fang|ghok|grayhoof|felguard/i,
      },
      {
        name: "Upper Blackrock Spire",
        final: /drakkisath/i,
        bosses: /emberseer|solakar|father flame|runewatcher|goraluk|rend blackhand|gyth|the beast|valthalak|drakkisath/i,
      },
    ],
  },
];

const BY_WING = new Map(SPLITS.flatMap((s) => [s.full, ...s.halves.map((h) => h.name)].map((n) => [n, s] as const)));

export const isWing = (instance: string) => BY_WING.has(instance);

// The dungeon a half belongs to ("Stratholme (Live)" -> "Stratholme"); any
// other name comes back as it is
export const wholePlace = (instance: string) => BY_WING.get(instance)?.whole ?? instance;

// The name to file a run under, from the bosses it pulled
export function wingName(instance: string, bosses: Pull[] | null | undefined): string {
  const split = SPLITS.find((s) => s.whole === wholePlace(instance));
  if (!split) return instance;
  const pulls = bosses ?? [];
  const [a, b] = split.halves;
  const done = (h: Half) => pulls.some((p) => p.kill && h.final.test(p.name));
  if (done(a) && done(b)) return split.full;
  if (done(a)) return a.name;
  if (done(b)) return b.name;
  const count = (h: Half) => pulls.filter((p) => h.bosses.test(p.name)).length;
  const diff = count(a) - count(b);
  if (diff === 0) return split.whole;
  return diff > 0 ? a.name : b.name;
}

// Whether a run of a half killed its final boss. Null for places that
// aren't split, where "cleared" goes by the boss list instead.
export function wingCleared(instance: string, bosses: Pull[] | null | undefined): boolean | null {
  const split = BY_WING.get(instance);
  if (!split) return null;
  return (bosses ?? []).some((b) => b.kill && split.halves.some((h) => h.final.test(b.name)));
}
