// Raid attunements (2026-12-24, "have tracker track attunements too for
// raids?"). The addon (1.9.34+) sends which quests of a chain the character
// has finished and has in the log, and how many of the key item it holds;
// that rides along in characters.pvp.attune. Of Forever's three raids only
// Onyxia's Lair asks for one: guides list none for Hyjal Summit or Barrow
// Deeps. A new raid's quests go in QUESTS in the addon as well as here.

// place: the dungeon it's done in, as runs name it. back: where to go once
// there's nothing left to get (who takes each quest is from the encyclopedia)
export type Step = { ids: number[]; name: string; todo: string; place?: string; back?: string };
// The Horde's three skulls can be done in any order, so they're one step
const HORDE: Step[] = [
  { ids: [4903], name: "Warlord's Command", todo: "Get it from Warlord Goretooth in Kargath, Badlands. Beat Omokk, Voone and Wyrmthalak in Lower Blackrock Spire, and find the documents there.", place: "Lower Blackrock Spire", back: "Go back to Warlord Goretooth in Kargath, Badlands." },
  { ids: [4941], name: "Eitrigg's Wisdom", todo: "Talk to Eitrigg in Orgrimmar, then Thrall." },
  { ids: [4974], name: "For The Horde!", todo: "Bring Rend Blackhand's head from Upper Blackrock Spire to Thrall.", place: "Upper Blackrock Spire", back: "Take Rend's head to Thrall in Orgrimmar." },
  { ids: [6566], name: "What the Wind Carries", todo: "Listen to Thrall in Orgrimmar." },
  { ids: [6567], name: "The Champion of the Horde", todo: "Find Rexxar, who walks the road through Desolace." },
  { ids: [6568], name: "The Testament of Rexxar", todo: "Take Rexxar's testament to Myranda the Hag in the Western Plaguelands." },
  { ids: [6569], name: "Oculus Illusions", todo: "Collect 20 Black Dragonspawn Eyes in Upper Blackrock Spire for Myranda.", place: "Upper Blackrock Spire", back: "Take the eyes to Myranda the Hag in the Western Plaguelands." },
  { ids: [6570], name: "Emberstrife", todo: "Wear Myranda's amulet and talk to Emberstrife in his cave in Dustwallow Marsh." },
  { ids: [6582, 6583, 6584], name: "The Test of Skulls: Scryer, Somnus and Chronalis", todo: "Kill Scryer in Winterspring, Somnus in the Swamp of Sorrows and Chronalis in Tanaris, in any order.", back: "Take the skulls to Emberstrife in his cave in Dustwallow Marsh." },
  { ids: [6585], name: "The Test of Skulls, Axtroz", todo: "Kill Axtroz in the Wetlands, near Grim Batol.", back: "Take Axtroz's skull to Emberstrife in his cave in Dustwallow Marsh." },
  { ids: [6601], name: "Ascension...", todo: "Take the drained amulet to Rexxar in Desolace." },
  { ids: [6602], name: "Blood of the Black Dragon Champion", todo: "Loot General Drakkisath's blood in Upper Blackrock Spire and bring it to Rexxar.", place: "Upper Blackrock Spire", back: "Take the blood to Rexxar, who walks the road through Desolace." },
];
const ALLIANCE: Step[] = [
  { ids: [4182], name: "Dragonkin Menace", todo: "Get it from Helendis Riverhorn at Morgan's Vigil, Burning Steppes, and kill the dragonkin nearby.", back: "Go back to Helendis Riverhorn at Morgan's Vigil, Burning Steppes." },
  { ids: [4183, 4184, 4185, 4186, 4223, 4224], name: "The True Masters", todo: "Follow the letters between Lakeshire, Stormwind and the Burning Steppes, then see Marshal Maxwell." },
  { ids: [4241], name: "Marshal Windsor", todo: "Find Marshal Windsor in the Blackrock Depths prison.", place: "Blackrock Depths" },
  { ids: [4242], name: "Abandoned Hope", todo: "Report back to Marshal Maxwell." },
  { ids: [4264], name: "A Crumpled Up Note", todo: "Loot the note from enemies in Blackrock Depths and take it to Windsor.", place: "Blackrock Depths" },
  { ids: [4282], name: "A Shred of Hope", todo: "Beat General Angerforge and Golem Lord Argelmach in Blackrock Depths for Windsor's papers.", place: "Blackrock Depths", back: "Go back to Marshal Windsor in the Blackrock Depths prison." },
  { ids: [4322], name: "Jail Break!", todo: "Escort Windsor out of Blackrock Depths.", place: "Blackrock Depths", back: "See Marshal Maxwell at Morgan's Vigil, Burning Steppes." },
  { ids: [6402], name: "Stormwind Rendezvous", todo: "Meet Squire Rowe at Stormwind's gates." },
  { ids: [6403], name: "The Great Masquerade", todo: "Follow Windsor to Stormwind Keep." },
  { ids: [6501], name: "The Dragon's Eye", todo: "See Haleh in her cave in Winterspring." },
  { ids: [6502], name: "Drakefire Amulet", todo: "Loot General Drakkisath's blood in Upper Blackrock Spire and take it to Haleh.", place: "Upper Blackrock Spire", back: "Take the blood to Haleh in her cave in Winterspring." },
];

export const NO_ATTUNEMENT = ["Hyjal Summit", "Barrow Deeps"];
export const ONYXIA = "Onyxia's Lair";

export type AttuneData = { done: number[]; active: { id: number; left: string[] }[]; amulet: number; bank: number };

const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []); // an empty Lua table arrives as {}
// What the addon sent, or null when it sent nothing usable
export function cleanAttune(raw: unknown): AttuneData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== undefined && r.v !== 1) return null;
  return {
    done: [...new Set(list(r.done).map(int).filter(Boolean))].slice(0, 100),
    active: list(r.active).slice(0, 40).flatMap((a) => {
      const x = (a ?? {}) as Record<string, unknown>;
      return int(x.id) ? [{ id: int(x.id), left: list(x.left).filter((s): s is string => typeof s === "string").map((s) => s.slice(0, 120)).slice(0, 8) }] : [];
    }),
    amulet: int(r.amulet),
    bank: int(r.bank),
  };
}

export type StepView = Step & { state: "done" | "active" | "todo"; got: number; left: string[]; handIn: string | null };
export type Attunement = {
  attuned: boolean;
  started: boolean;
  steps: StepView[];
  done: number;
  next: StepView | null;
  // The amulet has to be in the bags to get in
  amulet: "bags" | "bank" | "missing";
};

export function onyxia(data: AttuneData, faction: string | null | undefined): Attunement {
  const has = new Set(data.done);
  // The quests say which side they're on when the faction isn't known
  const chain = /alliance/i.test(faction ?? "") || (!faction && ALLIANCE.some((s) => s.ids.some((i) => has.has(i)))) ? ALLIANCE : HORDE;
  const last = chain.length - 1;
  const amulet = data.amulet > 0 ? "bags" : data.bank > 0 ? "bank" : "missing";
  const attuned = chain[last].ids.every((i) => has.has(i)) || amulet !== "missing";
  const on = new Map(data.active.map((a) => [a.id, a.left]));
  // A later quest done or under way means the ones before it are done
  const reached = attuned ? last + 1 : Math.max(-1, ...chain.map((s, i) => (s.ids.some((x) => has.has(x) || on.has(x)) ? i : -1)));
  const steps = chain.map((s, i): StepView => {
    const got = i < reached ? s.ids.length : s.ids.filter((x) => has.has(x)).length;
    const state = got === s.ids.length ? "done" : got > 0 || s.ids.some((x) => on.has(x)) ? "active" : "todo";
    const left = state === "active" ? s.ids.flatMap((x) => on.get(x) ?? []) : [];
    const ready = state === "active" && !left.length && s.ids.every((x) => has.has(x) || on.has(x));
    return { ...s, state, got, left, handIn: ready ? s.back ?? null : null };
  });
  const done = steps.filter((s) => s.state === "done").length;
  return { attuned, started: reached >= 0, steps, done, next: steps.find((s) => s.state !== "done") ?? null, amulet };
}

// The step a dungeon run would do now: in the quest log, with something left
// to get there. null when there isn't one, or the addon hasn't said.
export function dungeonStep(data: AttuneData | null, faction: string | null | undefined): { place: string; name: string; todo: string; last: boolean } | null {
  if (!data) return null;
  const a = onyxia(data, faction);
  const s = a.attuned ? undefined : a.steps.find((x) => x.place && x.state === "active" && x.left.length);
  return s ? { place: s.place!, name: s.name, todo: s.todo, last: s === a.steps[a.steps.length - 1] } : null;
}

// A step that only needs handing in
export function handInStep(data: AttuneData | null, faction: string | null | undefined): { name: string; back: string; last: boolean } | null {
  if (!data) return null;
  const a = onyxia(data, faction);
  const s = a.attuned ? undefined : a.steps.find((x) => x.handIn);
  return s ? { name: s.name, back: s.handIn!, last: s === a.steps[a.steps.length - 1] } : null;
}
