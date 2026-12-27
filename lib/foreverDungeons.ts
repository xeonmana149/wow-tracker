import { isWing, wholePlace } from "./instanceWings";
import guides from "./data/forever-dungeons.json";

// Wowhead's Forever dungeon guides (2026-12-03, "ravasaur hunters are not
// bosses, we should use wowhead for that info first"): each guide's boss
// list, npc ids, boss screenshots and header picture, taken from
// wowhead.com/forever/guide/<slug>-dungeon-overview-location-rewards.
// Server fetches of wowhead.com are refused (403), so the data lives in
// lib/data/forever-dungeons.json; refresh it from the browser when Forever
// adds a dungeon.
//
// Guide entries are written for people, not matched to the combat log:
// "Izha'Rel and Tor'Rel", "Pyroguard Emberseer - Hall of Binding",
// "Ragglesnout (Rare)", "Event: Mutanus the Devourer". bossEntry() matches
// a pulled name against them loosely.

type Guide = { g: string; h: string | null; b: [string, number | null, string | null][] };
const GUIDES = guides as Guide[];

export type DungeonBoss = { label: string; name: string; npc: number | null; image: string | null; rare: boolean; event: boolean };

const HEADER = "https://wow.zamimg.com/optimized/guide-header-revamp/uploads/guide/header/";
const SHOT = "https://wow.zamimg.com/uploads/screenshots/normal/";

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/^the[\s-]+/, "")
    .replace(/[^a-z0-9]/g, "");

// Combat-log zone names that don't match a guide slug. Regrowth Vestibule is
// a wing of The Shaper's Terrace (Vitrix is fought there), so it shares its
// art and bosses but has no total of its own.
const ALIASES: Record<string, string[]> = {
  // Both halves in one run (lib/instanceWings.ts)
  stratholmefull: ["stratholme-live-side", "stratholme-undead-side"],
  blackrockspirefull: ["lower-blackrock-spire", "upper-blackrock-spire"],
  blackrockspire: ["lower-blackrock-spire", "upper-blackrock-spire"],
  diremauleast: ["dire-maul-warpwood-quarter-east"],
  diremaulwest: ["dire-maul-capital-gardens-west"],
  diremaulnorth: ["dire-maul-gordoks-commons-north"],
  diremaulseveralwings: ["dire-maul-warpwood-quarter-east", "dire-maul-capital-gardens-west", "dire-maul-gordoks-commons-north"],
  scarletmonasteryseveralwings: ["scarlet-monastery-graveyard", "scarlet-monastery-library", "scarlet-monastery-armory", "scarlet-monastery-cathedral"],
  regrowthvestibule: ["the-shapers-terrace"],
  hiddenwash: ["the-shapers-terrace"],
  sunkentemple: ["the-temple-of-atalhakkar"],
  templeofatalhakkar: ["the-temple-of-atalhakkar"],
  stockade: ["the-stockade"],
  stormwindstockade: ["the-stockade"],
  razorfenkraul: ["razerfen-kraul"],
  dalaran: ["city-of-dalaran"],
};
// Zones that are a part of a dungeon, not the whole of it
const PARTIAL = new Set(["regrowthvestibule"]);

function guidesFor(instance: string): Guide[] {
  const k = key(instance);
  if (ALIASES[k]) return GUIDES.filter((g) => ALIASES[k].includes(g.g));
  const exact = GUIDES.filter((g) => key(g.g) === k);
  if (exact.length) return exact;
  // Wings: "Scarlet Monastery" -> its four guides, "Dire Maul" -> three
  return GUIDES.filter((g) => key(g.g).startsWith(k));
}

function clean(label: string) {
  return label
    .replace(/\s*\((?:rare|rare spawn|scourge event only)\)\s*/gi, " ")
    .replace(/^(?:event|special boss):\s*/i, "")
    .replace(/\s*<[^>]*>\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dungeonBosses(instance: string): DungeonBoss[] {
  return guidesFor(instance).flatMap((g) =>
    g.b.map(([label, npc, file]) => ({
      label,
      name: clean(label),
      npc,
      image: file ? SHOT + file : null,
      rare: /\(rare/i.test(label),
      // Not a boss to kill: events, chests, gauntlets. ("Plaguemaw the
      // Rotting Event" is a boss, so "Event" alone doesn't count.)
      event: /^event:|scourge event|aku.mai event|coffers|chest of|gauntlet|grim guzzler|defenders$/i.test(label),
    }))
  );
}

// The wide guide header picture, for instance tiles
export function dungeonHeaderUrl(instance: string): string | null {
  const h = guidesFor(instance).find((g) => g.h)?.h;
  return h ? HEADER + h : null;
}

// The guide entry a pulled boss belongs to, or null when the guide doesn't
// list it. Entries naming two bosses ("X and Y", "X & Y", "X / Y") match
// either; "X - Hall of Binding" matches X.
export function bossEntry(instance: string, boss: string): DungeonBoss | null {
  const b = key(bossName(boss));
  if (b.length < 3) return null;
  // A boss from the other side of Stratholme is still a boss
  for (const e of dungeonBosses(wholePlace(instance))) {
    const parts = [e.name, ...e.name.split(/\s+(?:and|&)\s+|\s*\/\s*|\s+-\s+/i)].map(key).filter((p) => p.length >= 3);
    if (parts.some((p) => p === b || p.includes(b) || b.includes(p))) return e;
  }
  return null;
}

export function hasDungeonGuide(instance: string) {
  return guidesFor(instance).length > 0;
}

// The bosses a full clear needs: one guide covering the whole place, rares
// and events left out. Null when the place is several wings or only part
// of a dungeon, where a total would be wrong.
export function dungeonBossList(instance: string): string[] | null {
  if (PARTIAL.has(key(instance))) return null;
  const gs = guidesFor(instance);
  if (gs.length !== 1 && !isWing(instance)) return null;
  const list = dungeonBosses(instance).filter((e) => !e.rare && !e.event).map((e) => e.name);
  return list.length ? list : null;
}

// Whether a pull was a boss. The combat log also reports scripted fights
// that aren't (the Ravasaur Hunters pack in The Shaper's Terrace), so where
// Wowhead has a guide for the place, only what it lists counts - plus any
// name in `also` (Forever Logs' encounter list, which has event fights like
// Blackrock Depths' Ring of the Law under their own names).
export function isBossPull(instance: string, boss: string, also?: string[] | null): boolean {
  if (!hasDungeonGuide(instance)) return true;
  if (bossEntry(instance, bossName(boss))) return true;
  const b = key(boss);
  return !!also?.some((n) => key(n) === b);
}

// Whether a pulled name is the boss a list entry names
export function sameBoss(entry: string, pulled: string): boolean {
  const b = key(bossName(pulled));
  if (LISTED_AS[b] === key(entry)) return true;
  const parts = [entry, ...entry.split(/\s+(?:and|&)\s+|\s*\/\s*|\s+-\s+/i)].map(key).filter((p) => p.length >= 3);
  return b.length >= 3 && parts.some((p) => p === b || p.includes(b) || b.includes(p));
}

// Raid encounters whose name in the game is not the boss's name in
// the lists (2026-12-22): the same encounter ids, 3340 to 3342, on Warcraft
// Logs. They used to count as extra bosses, with these three "not killed".
const LISTED_AS: Record<string, string> = {
  sylvestrisandstormwraith: "sylvestrisdusksong",
  priestessoftheeclipse: "anarachillwind",
  therestorationofalaro: "elderminderel",
  // Barrow Deeps, encounter 3485 on both sides (2026-12-27)
  tormentofthesayaad: "ravusanddarlissa",
};

// Encounters the combat log names differently from Wowhead's guide. The
// Shaper's Terrace's "Ravasaur Hunters" encounter (id 3499) is Izha'Rel and
// Tor'Rel: people die to Tor'Rel during it.
const ENCOUNTER_NAMES: Record<string, string> = {
  ravasaurhunters: "Izha'Rel and Tor'Rel",
  // Krol'dok Stronghold's last boss is "Overseer Mugg" in the log
  overseermugg: "Overlord Mugg",
};

// A boss's Wowhead page (2026-12-04): the NPC from the dungeon guide, else a
// search by name
export function bossUrl(instance: string, boss: string): string {
  const npc = bossEntry(instance, bossName(boss))?.npc;
  return npc
    ? `https://www.wowhead.com/forever/npc=${npc}`
    : `https://www.wowhead.com/forever/search?q=${encodeURIComponent(bossName(boss))}`;
}

// The name to show for a pulled encounter
export function bossName(boss: string): string {
  return ENCOUNTER_NAMES[key(boss)] ?? boss;
}
