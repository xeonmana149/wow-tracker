import type { ListKind } from "../../../lib/bisSlots";
import type { Role } from "../../../lib/runRole";

// What the Performance page's run view gets (built by lib/runReview.ts).
// Numbers here all come from the tray app's combat log; Warcraft Logs
// parses arrive separately (Parses, from /api/runs/parses).

import type { RunUpdate } from "../../../lib/patchNotes";

export type Kind = "dungeons" | "raids";
export type Metric = "dps" | "hps";
export type StatusKind = "full" | "partial" | "wipe" | "kills" | "none";

export type Summary = {
  id: string;
  place: string;
  start: string;
  duration: number;
  size: number;
  killed: number;
  total: number | null;
  wipes: number;
  status: StatusKind;
  ours: string[]; // our characters who were in it
  art: string; // CSS background-image
};

export type Spell = { id: number | null; name: string; pet?: string; amount: number; hits: number; crits: number; max: number };
export type Scope = {
  seconds: number;
  damage: number;
  healing: number;
  taken: number;
  damageSpells: Spell[] | null; // null: this run is from before they were saved per boss
  healingSpells: Spell[] | null;
  takenFrom: Spell[] | null;
  group: { name: string; damage: number; healing: number; taken: number }[];
};

export type Attempt = {
  index: number; // position in the run's pulls; parses are keyed by it
  n: number;
  kill: boolean;
  fullWipe: boolean;
  duration: number;
  into: number; // seconds into the run
  groupDeaths: number;
  firstDeath: { name: string; spell: string | null; killer: string | null } | null;
  rate: number | null; // the player's DPS or HPS on this pull
  amount: number | null;
  share: number | null; // of the group's damage or healing on this pull
  deaths: number; // the player's
};
export type Mark = { value: number; runId: string; start: string };
export type Boss = {
  id: number;
  name: string;
  url: string;
  image: string | null;
  killed: boolean;
  shown: number; // the pull whose numbers the row shows
  attempts: Attempt[];
  // The player's earlier kills of it, from every stored run
  kills: number;
  wipes: number;
  best: Mark | null;
  last: Mark | null;
  fastest: Mark | null;
};

export type Loot = {
  key: string;
  item: string;
  id: number | null;
  q: number;
  count: number;
  who: string | null; // who got it
  from: string | null;
  roll: { winner: string | null; allPassed: boolean; rows: { name: string; pick: string | null; roll: number | null }[]; unnamed: { n: number; pick: string }[] } | null;
  wanted: string[]; // characters with it on their Pre-BiS list
  slot: string | null; // the gear slot it fits, when the site knows the item
};

export type Member = {
  name: string;
  id: string | null; // on this site
  cls: string | null;
  spec: string | null;
  role: Role | null;
  level: number | null;
  damage: number;
  healing: number;
  taken: number;
  dps: number;
  hps: number;
  deaths: number;
  interrupts: number;
  dispels: number;
  crit: number | null; // % of damage (healers: healing) hits
};

export type Visit = { id: string; start: string; duration: number; rate: number; killed: number; total: number | null; wipes: number; deaths: number; status: StatusKind };

export type PreBis = {
  suggested: boolean; // a guide's list, not their own
  total: number;
  worn: number;
  dropped: { id: number; item: string; who: string | null }[]; // on the list and dropped this run
  here: { id: number; item: string; slot: string | null; from: string; color: string | null; icon: string | null }[]; // still needed, drops here
};

// The review above the tabs (lib/runCoach.ts)
export type CoachChange = { label: string; then: string; now: string; pct: number | null; better: "up" | null; hint: string };
type PullSide = { length: number; deaths: number; group: number; rate: number | null; kicks: number | null };
export type Coach = {
  // The one thing most worth fixing; null when nothing stands out
  focus: {
    title: string;
    why: string;
    pull: { boss: number; name: string; index: number; label: string } | null;
    deaths: { name: string; into: number; hits: { spell: string; amount: number }[] }[];
    versus: { wipe: PullSide; kill: PullSide } | null;
  } | null;
  good: string[];
  // Against their last run here in the same role
  since: { runId: string; start: string; rows: CoachChange[]; notes: string[]; gear: string[] } | null;
};

// The Progress tab (lib/runProgress.ts)
export type Goal = { kind: "clean" | "rate" | "alive"; boss: string; value: number | null; text: string; why: string };
export type Progress = {
  since: { runId: string; start: string } | null; // the run the checked goals come from
  checks: (Goal & { met: boolean | null; got: string })[]; // null: this run couldn't test it
  goals: Goal[];
  // Bosses killed in this run and before it
  bosses: { name: string; index: number; now: number; seconds: number; usual: number; kills: number; best: Mark & { seconds: number; spells: Spell[] | null } }[];
  dead: { boss: string; down: number; of: number; lost: number | null }[];
  kills: number;
  rezzes: boolean; // whether this run's log kept resurrections
  form: { runId: string; start: string; index: number; bosses: number; gear: string[] }[]; // oldest first
};

export type Detail = Summary & {
  progress: Progress;
  updates: RunUpdate[]; // game updates that touched their class or this place, oldest first
  coach: Coach;
  kind: Kind;
  url: string;
  statusLabel: string;
  missing: string[];
  loggedBy: string[];
  bossSeconds: number;
  trashKills: number;
  hero: string;
  focus: Member & { ownerId: string | null };
  metric: Metric;
  overheal: number;
  consumables: { name: string; n: number }[];
  bosses: Boss[];
  whole: Scope;
  pulls: Record<number, Scope>;
  icons: Record<number, string>;
  itemIcons: Record<number, string>;
  roster: Member[];
  // Everyone's biggest abilities over the whole run, by name (Meters tab)
  meters: Record<string, { damage: Spell[]; healing: Spell[]; taken: Spell[] }>;
  deaths: { into: number; name: string; killer: string | null; spell: string | null; boss: string | null }[];
  kicks: { by: string; kind: "interrupt" | "dispel"; spell: string; n: number }[];
  loot: Loot[] | null; // null: nobody's addon recorded this run
  rewards: { runs: number; money: number; xp: number; rep: { name: string; n: number }[]; quests: string[] } | null; // null: not this player's addon
  list: ListKind; // the gear list `prebis` and `wanted` go by
  prebis: PreBis | null; // null: no list, or not on this site
  history: { visits: Visit[]; runs: number; bossKills: number; bossWipes: number; best: Mark | null; fastest: Mark | null };
  wcl: { report: string | null; memberIds: string[] } | null; // raids only
};

export type KillRank = {
  at: number;
  percent: number; // against the day it happened
  today: number | null;
  pool: number | null;
  amount: number;
  seconds: number;
  spec: string | null;
  url: string | null;
};
export type Parses = {
  // busy: Warcraft Logs couldn't answer (usually its hourly allowance)
  status: "ok" | "busy" | "off";
  metric: Metric;
  profile: string | null;
  history: boolean; // whether every kill was looked up (our characters only)
  bestAvg: number | null;
  medianAvg: number | null;
  kills: number;
  bosses: { id: number; name: string; kills: number; best: number | null; median: number | null; ranks: KillRank[] }[];
  pulls: Record<number, KillRank>; // the player's kills in this run
  fights: Record<number, string>; // this run's fights on Warcraft Logs
  group: Record<string, { index: number; percent: number; metric: Metric }[]>; // by nameKey
};
