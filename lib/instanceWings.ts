// Dungeons that are one map but several different runs. The combat log names
// the whole map, so which bosses died says which half (or wing) it was. Worked out when a
// run is read (lib/runs.ts), never stored, so older runs are split too.
//
// - Stratholme (map 329): Live ends at Balnazzar, Undead at Baron Rivendare
//   (2026-12-22, "can we seperate strat into live and undead and full runs").
// - Blackrock Spire (map 229): Lower ends at Overlord Wyrmthalak, Upper at
//   General Drakkisath (2026-12-22, "you need to seperate upper and lower
//   blackrock spire too").
//
// - Dire Maul (map 429): East ends at Alzzin the Wildshaper, West at Prince
//   Tortheldrin, North at King Gordok (2026-12-23, "seperate dire maul into
//   east west and north too"). Its wings have their own entrances, so two
//   runs close together aren't pieces of one run (sameVisit).
//
// - Scarlet Monastery (map 189): Graveyard ends at Bloodmage Thalnos,
//   Library at Arcanist Doan, Armory at Herod, Cathedral at Mograine and
//   Whitemane (2026-12-23, "seperate scarlet monastery wings too"). Separate
//   entrances too.
//
// Several final bosses killed: Full. A run that killed none goes to the half
// it pulled more bosses in, and isn't a clear. The halves' names match
// Wowhead's guide names (lib/foreverDungeons.ts).

type Pull = { name: string; kill?: boolean };
type Half = { name: string; final: RegExp; bosses: RegExp };
// `full`: the name for a run that finished more than one half. `apart`: the
// halves are entered separately.
type Split = { whole: string; full: string; apart?: boolean; halves: Half[] };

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
  {
    whole: "Dire Maul",
    full: "Dire Maul (Several wings)",
    apart: true,
    halves: [
      { name: "Dire Maul (East)", final: /alzzin/i, bosses: /pusillin|lethtendris|hydrospawn|zevrim|alzzin|isalien/i },
      { name: "Dire Maul (West)", final: /tortheldrin/i, bosses: /tendris|kalendris|tsu'?zee|tzu'?see|illyanna|immol'?thar|hel'?nurath|tortheldrin/i },
      { name: "Dire Maul (North)", final: /gordok/i, bosses: /mol'?dar|kreeg|fengus|slip'?kik|kromcrush|cho'?rush|gordok/i },
    ],
  },
  {
    whole: "Scarlet Monastery",
    full: "Scarlet Monastery (Several wings)",
    apart: true,
    halves: [
      { name: "Scarlet Monastery (Graveyard)", final: /thalnos/i, bosses: /vishas|thalnos|azshir|fallen champion|ironspine/i },
      { name: "Scarlet Monastery (Library)", final: /doan/i, bosses: /loksey|doan/i },
      { name: "Scarlet Monastery (Armory)", final: /herod/i, bosses: /herod/i },
      { name: "Scarlet Monastery (Cathedral)", final: /mograine|whitemane/i, bosses: /mograine|whitemane|fairbanks/i },
    ],
  },
];

const BY_WING = new Map(SPLITS.flatMap((s) => [s.full, ...s.halves.map((h) => h.name)].map((n) => [n, s] as const)));

export const isWing = (instance: string) => BY_WING.has(instance);

// The dungeon a half belongs to ("Stratholme (Live)" -> "Stratholme"); any
// other name comes back as it is
export const wholePlace = (instance: string) => BY_WING.get(instance)?.whole ?? instance;

// The other halves of the place a wing belongs to
export const otherWings = (instance: string): string[] => {
  const split = BY_WING.get(instance);
  return !split || instance === split.full ? [] : split.halves.map((h) => h.name).filter((n) => n !== instance);
};

// The name to file a run under, from the bosses it pulled
export function wingName(instance: string, bosses: Pull[] | null | undefined): string {
  const split = SPLITS.find((s) => s.whole === wholePlace(instance));
  if (!split) return instance;
  const pulls = bosses ?? [];
  const done = split.halves.filter((h) => pulls.some((p) => p.kill && h.final.test(p.name)));
  if (done.length) return done.length > 1 ? split.full : done[0].name;
  const counts = split.halves.map((h) => ({ name: h.name, n: pulls.filter((p) => h.bosses.test(p.name)).length })).sort((a, b) => b.n - a.n);
  return counts[0].n > counts[1].n ? counts[0].name : split.whole;
}

// The boss on a run of `instance` that an item comes from, given every boss
// known to drop it: undefined when they are all in another half. A source
// that belongs to no half (a chest, the trash) could be in this one.
export function sourceHere(instance: string, bosses: string[]): string | undefined {
  const split = BY_WING.get(instance);
  if (!split || instance === split.full) return bosses[0];
  const at = bosses.map((name) => ({ name, wing: wingName(split.whole, [{ name }]) }));
  return (at.find((b) => b.wing === instance) ?? at.find((b) => b.wing === split.whole))?.name;
}

// Whether two back-to-back logs of one place can be pieces of one run: not
// when they are different wings with their own entrances
export function sameVisit(instance: string, a: Pull[] | null | undefined, b: Pull[] | null | undefined): boolean {
  if (!SPLITS.some((s) => s.apart && s.whole === wholePlace(instance))) return true;
  const [x, y] = [wingName(instance, a), wingName(instance, b)];
  return x === y || !isWing(x) || !isWing(y);
}

// Whether a run of a half killed its final boss. Null for places that
// aren't split, where "cleared" goes by the boss list instead.
export function wingCleared(instance: string, bosses: Pull[] | null | undefined): boolean | null {
  const split = BY_WING.get(instance);
  if (!split) return null;
  return (bosses ?? []).some((b) => b.kill && split.halves.some((h) => h.final.test(b.name)));
}
