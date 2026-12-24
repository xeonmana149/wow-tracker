// Types shared by the goals engine (lib/goals.ts, server only) and the pages
// that show it: the Pre-BiS card, the group planner and the dashboard.
import type { Price, Purse } from "./currencies";
import type { Role } from "./runRole";

export type CraftInfo = {
  recipeId: number;
  prof: string;
  cost: number | null; // every material at today's listings (null = not all to be had)
  short: { name: string; need: number; got: number }[];
  crafters: { character: string; owner: string | null }[];
  bop: boolean; // binds when made: only the wearer can craft it
};

export type GoalPlace = {
  place: string; // as runs name it: "Lower Blackrock Spire"
  guide: string; // the encyclopedia page
  raid: boolean;
  boss: string | null; // null = a quest there
  quest: string | null;
  chance: number | null;
  forever: boolean; // the chance is Wowhead's for Forever, else Classic's
  kills: number | null; // logged kills of the boss with this character in the group
};

export type GoalAction = {
  buy: number | null; // cheapest listing, copper
  listed: number;
  craft: CraftInfo | null;
  at: GoalPlace | null;
  vendor: { name: string; zone: string; copper: number | null; tokens: Price[] | null } | null;
};

export type Goal = GoalAction & { itemId: number; name: string; color: string | null; slot: string };

// An Onyxia attunement step a dungeon run would do (lib/attunements.ts)
export type RaidStep = { place: string; guide: string; name: string; todo: string; last: boolean };

export type Person = {
  id: string;
  name: string;
  owner: string;
  userId: string | null;
  cls: string;
  spec: string | null;
  level: number;
  faction: string | null;
  roles: Role[]; // roles set on the character, main one first
  canBe: Role[]; // every role the class can do
  gold: number;
  purse: Purse | null; // currencies held
  // Their own list (Pre-BiS or BiS, whichever was asked for), or a guide's when they have none
  from: "list" | "set" | null;
  setName: string | null;
  worn: number;
  total: number;
  goals: Goal[];
  step: RaidStep | null;
  handIn: { name: string; back: string; last: boolean } | null; // an attunement step that's ready
  skills: { name: string; skill: number }[];
  crafts: { recipeId: number; itemId: number; name: string; color: string; icon: string | null; prof: string; cost: number; profit: number; perDay: number }[];
};

// `timed`: runs that got through most of the place, which the times are from
export type PlaceStats = { place: string; timed: number; runs: number; median: number | null; fastest: number | null; wipes: number };

export type PlannerData = { people: Person[]; places: PlaceStats[]; house: string | null; snapT: number | null };
