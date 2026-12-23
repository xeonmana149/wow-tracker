import { hasDungeonGuide } from "./foreverDungeons";
import { INSTANCE_BY_MAP, isWorldZone } from "./instanceMaps";
import { sameVisit, wholePlace, wingName } from "./instanceWings";

// Dungeon and raid runs from the combat log - see sql/instance-runs.sql.
// The tray app's combatlog.js builds these; /api/runs stores them and the
// character page's Runs tab shows them.

// Zones the log names separately that are part of one dungeon (2026-12-03,
// "regrowth vestibule is actually part of the shapers terrace"). Tray 2.2.69
// keeps them in one run; this files runs from older trays under the dungeon.
// The Hidden Wash (Snowtalon) too (2026-12-04, "hidden wash is also part
// of shapers terrace").
const PART_OF: Record<string, string> = {
  "Regrowth Vestibule": "The Shaper's Terrace",
  "The Hidden Wash": "The Shaper's Terrace",
  // The raid under the name of the zone outside it (2026-12-22, two runs)
  "Mount Hyjal": "Hyjal Summit",
};

// Raid or dungeon by place, not group size (2026-12-03, "blackrock spire
// isnt a raid"): the tray calls any group over 5 a raid, so a 10-player
// Blackrock Spire came in as one. Places with a Wowhead dungeon guide are
// dungeons, these are raids, and only unknown places keep the tray's guess.
const RAIDS = new Set(
  // Forever Logs and the game may say "The Barrow Deeps" (2026-12-10, raids out)
  ["Onyxia's Lair", "Onyxia", "Hyjal Summit", "Barrow Deeps", "The Barrow Deeps", "Molten Core", "Blackwing Lair", "Zul'Gurub",
   "Ruins of Ahn'Qiraj", "Ahn'Qiraj Temple", "Temple of Ahn'Qiraj", "Naxxramas"].map((n) => n.toLowerCase())
);
export function runKind(instance: string, fallback: "dungeon" | "raid"): "dungeon" | "raid" {
  if (RAIDS.has(instance.toLowerCase())) return "raid";
  if (hasDungeonGuide(instance)) return "dungeon";
  return fallback;
}

// Whether a stored run is a raid. Runs stored before runKind() existed
// can say "raid" for a dungeon, so this asks the place again.
export function isRaid(r: { instance: string; kind: string }): boolean {
  return runKind(placeName(r.instance), r.kind === "raid" ? "raid" : "dungeon") === "raid";
}

// A run's dungeon by its map id (see instanceMaps.ts): the log can name a
// dungeon after the zone outside it, and its wings by their own names.
// `known` is the name other stored runs on that map use, for a map id not
// in the table that came in under a world zone's name.
export function instanceName(name: string, mapId: number | null | undefined, known?: string | null): string {
  if (mapId != null && INSTANCE_BY_MAP[mapId]) return INSTANCE_BY_MAP[mapId];
  if (isWorldZone(name) && known && !isWorldZone(known)) return known;
  return PART_OF[name] ?? name;
}

// The dungeon a zone belongs to, for runs stored before that (2026-12-03)
export function placeName(instance: string): string {
  return PART_OF[instance] ?? instance;
}

// Every zone name the log uses for a dungeon (itself and its wings)
export function placeZones(instance: string): string[] {
  // Runs are stored under the whole dungeon, not its side (instanceWings.ts)
  const place = wholePlace(placeName(instance));
  return [place, ...Object.keys(PART_OF).filter((k) => PART_OF[k] === place)];
}

export type RunSpell = {
  id: number | null;
  name: string;
  amount: number;
  hits: number;
  crits: number;
  max: number;
  pet?: string;
};

export type RunPlayer = {
  name: string;
  rawName?: string;
  guid?: string;
  isLogger?: boolean;
  damage: number;
  healing: number;
  overheal: number;
  taken: number;
  deaths: number;
  interrupts: number;
  dispels: number;
  active: number;
  dps: number;
  hps: number;
  // From tray 2.2.67 on: the highest level the log showed, and every spell
  // the player cast (lib/runClass.ts works out class and spec from these)
  level?: number;
  spells?: string[];
  damageSpells: RunSpell[];
  healingSpells: RunSpell[];
  takenFrom: RunSpell[];
  // From tray 2.2.68 on: potions, healthstones and the like by name, and
  // when they were first and last seen (unix seconds) - leaving partway
  consumables?: Record<string, number>;
  firstSeen?: number;
  lastSeen?: number;
};

// A hit a player took during a boss pull, totalled by spell and source
export type RunPullHit = { name: string; spell: string; amount: number; hits: number };
export type RunKick = { by: string; kind: "interrupt" | "dispel"; spell: string | null; target: string | null };
export type RunRez = { t: number; by: string | null; who: string; spell: string | null; boss: string | null };

// One player in one boss pull. The spell lists are that pull's alone
// (tray 2.2.85+, 2026-12-08); older runs only have the totals.
export type RunBossPlayer = {
  name: string;
  damage: number;
  healing: number;
  taken: number;
  deaths: number;
  damageSpells?: RunSpell[];
  healingSpells?: RunSpell[];
  takenFrom?: RunSpell[];
};
export const MAX_BOSS_SPELLS = 25;

export type RunBoss = {
  id: number;
  name: string;
  kill: boolean;
  start: number;
  duration: number;
  players: RunBossPlayer[];
  // From tray 2.2.68 on
  taken?: RunPullHit[];
  kicks?: RunKick[];
};

export type RunDeath = {
  t: number;
  name: string;
  killer: string | null;
  spell: string | null;
  boss: string | null;
  hits: { dt: number; source: string | null; spell: string; amount: number }[];
};

export type RunData = {
  group: RunPlayer[];
  bosses: RunBoss[];
  deaths: RunDeath[];
  rezzes?: RunRez[];
  // Feign Deaths taken out of `deaths` when the run is read (withoutFeignDeaths)
  feigns?: RunDeath[];
  // What each group member's addon saw (lib/runAddon.ts), by character name
  addon?: Record<string, import("./runAddon").AddonSession>;
};

// What the tray app sends for each run
export type UploadedRun = RunData & {
  key: string;
  logger: { guid: string; name: string; rawName?: string } | null;
  instance: string;
  instanceId: number;
  difficulty: number;
  kind: "dungeon" | "raid";
  start: number;
  end: number;
  duration: number;
  kills: number;
  finished?: boolean;
};

export type RunRow = {
  id: string;
  run_key: string;
  character_id: string;
  instance: string;
  difficulty: number | null;
  kind: string;
  started_at: string;
  ended_at: string;
  duration_s: number;
  kills: number;
  bosses_killed: number;
  deaths: number;
  group_size: number;
  data: RunData;
};

// The game's class colours (the combat log doesn't say anyone's class;
// lib/runClass.ts works it out from their spells). Same values as
// app/CharacterRow.tsx.
export const RUN_CLASS_COLORS: Record<string, string> = {
  Warrior: "#C79C6E",
  Paladin: "#F58CBA",
  Hunter: "#ABD473",
  Rogue: "#FFF569",
  Priest: "#FFFFFF",
  Shaman: "#0070DE",
  Mage: "#69CCF0",
  Warlock: "#9482C9",
  Druid: "#FF7D0A",
};

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, "0")}` : `${mm}:${String(sec).padStart(2, "0")}`;
}

// "3 h 20 min", for totals too long to need seconds
export function wholeHours(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

export function formatAmount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(0)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanSpells(v: unknown, max = 40): RunSpell[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, max).map((s) => ({
    id: typeof s?.id === "number" ? s.id : null,
    name: str(s?.name),
    amount: num(s?.amount),
    hits: num(s?.hits),
    crits: num(s?.crits),
    max: num(s?.max),
    ...(typeof s?.pet === "string" ? { pet: str(s.pet, 60) } : {}),
  }));
}

// Impossible hits (2026-12-09, "that discprency is huge and cantr be
// right"): the combat log sometimes writes a hit of exactly 2^31
// (2,147,483,648), and an Uldaman run counted five of them as one
// paladin's melee - 4.8M DPS at level 48. No real hit comes near
// MAX_REAL_HIT. Those hits are taken out of the spell lists and the
// totals; a spell whose impossible part isn't whole 2^31 hits is dropped.
// Tray 2.2.96 skips them while reading the log; this cleans uploads from
// older trays and the runs stored before.
export const MAX_REAL_HIT = 1_000_000;
const OVERFLOW_HIT = 2 ** 31;

function dropImpossibleHits(spells: RunSpell[] | undefined): number {
  if (!spells) return 0;
  let removed = 0;
  for (let i = spells.length - 1; i >= 0; i--) {
    const s = spells[i];
    if (s.max < MAX_REAL_HIT) continue;
    const bad = Math.floor(s.amount / OVERFLOW_HIT);
    const rest = s.amount - bad * OVERFLOW_HIT;
    const hits = s.hits - bad;
    if (bad > 0 && hits > 0 && rest < MAX_REAL_HIT * hits) {
      removed += bad * OVERFLOW_HIT;
      s.amount = rest;
      s.hits = hits;
      s.crits = Math.min(s.crits, hits);
      s.max = 0; // its real biggest hit isn't known
    } else {
      removed += s.amount;
      spells.splice(i, 1);
    }
  }
  spells.sort((a, b) => b.amount - a.amount);
  return removed;
}

// Fixes one run's data in place. Returns true if anything changed.
export function fixImpossibleHits(data: { group?: RunPlayer[]; bosses?: RunBoss[] }): boolean {
  let changed = false;
  const fix = (p: { damage: number; healing: number; taken: number; damageSpells?: RunSpell[]; healingSpells?: RunSpell[]; takenFrom?: RunSpell[] }) => {
    // A boss pull trimmed to totals (big raids, older trays) has no spell
    // list to check: whole 2^31 hits come off the total instead
    const whole = (total: number, list?: RunSpell[]) => (list ? dropImpossibleHits(list) : total - (total % OVERFLOW_HIT));
    const dmg = whole(p.damage, p.damageSpells);
    const heal = whole(p.healing, p.healingSpells);
    const taken = whole(p.taken, p.takenFrom);
    if (!dmg && !heal && !taken) return false;
    p.damage = Math.max(0, p.damage - dmg);
    p.healing = Math.max(0, p.healing - heal);
    p.taken = Math.max(0, p.taken - taken);
    changed = true;
    return true;
  };
  for (const p of data.group ?? []) {
    if (fix(p)) {
      p.dps = Math.round(p.damage / Math.max(1, p.active));
      p.hps = Math.round(p.healing / Math.max(1, p.active));
    }
  }
  for (const b of data.bosses ?? []) for (const p of b.players ?? []) fix(p);
  return changed;
}

// Trusts nothing about the upload's shape: keeps known fields, caps lists.
export function cleanRun(r: unknown): UploadedRun | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const logger = o.logger as Record<string, unknown> | null;
  if (typeof o.key !== "string" || !logger || typeof logger.name !== "string") return null;
  if (typeof o.instance !== "string" || !Array.isArray(o.group)) return null;
  const start = num(o.start), end = num(o.end);
  if (!start || end < start) return null;
  const group: RunPlayer[] = (o.group as Record<string, unknown>[]).slice(0, 40).map((p) => ({
    name: str(p?.name, 60),
    rawName: str(p?.rawName, 80),
    isLogger: p?.isLogger === true,
    damage: num(p?.damage),
    healing: num(p?.healing),
    overheal: num(p?.overheal),
    taken: num(p?.taken),
    deaths: num(p?.deaths),
    interrupts: num(p?.interrupts),
    dispels: num(p?.dispels),
    active: num(p?.active),
    dps: num(p?.dps),
    hps: num(p?.hps),
    ...(num(p?.level) > 0 ? { level: Math.min(200, Math.round(num(p?.level))) } : {}),
    ...(Array.isArray(p?.spells) ? { spells: (p.spells as unknown[]).slice(0, 120).map((x) => str(x, 80)).filter(Boolean) } : {}),
    damageSpells: cleanSpells(p?.damageSpells),
    healingSpells: cleanSpells(p?.healingSpells),
    takenFrom: cleanSpells(p?.takenFrom),
    ...(p?.consumables && typeof p.consumables === "object"
      ? {
          consumables: Object.fromEntries(
            Object.entries(p.consumables as Record<string, unknown>)
              .slice(0, 20)
              .map(([k, v]) => [str(k, 80), Math.min(999, Math.round(num(v)))] as [string, number])
              .filter(([k, v]) => k && v > 0)
          ),
        }
      : {}),
    ...(num(p?.firstSeen) > 0 ? { firstSeen: Math.round(num(p?.firstSeen)) } : {}),
    ...(num(p?.lastSeen) > 0 ? { lastSeen: Math.round(num(p?.lastSeen)) } : {}),
  }));
  const bosses: RunBoss[] = (Array.isArray(o.bosses) ? o.bosses : []).slice(0, 40).map((b: Record<string, unknown>) => ({
    id: num(b?.id),
    name: str(b?.name),
    kill: b?.kill === true,
    start: num(b?.start),
    duration: num(b?.duration),
    players: (Array.isArray(b?.players) ? b.players : []).slice(0, 40).map((p: Record<string, unknown>) => ({
      name: str(p?.name, 60),
      damage: num(p?.damage),
      healing: num(p?.healing),
      taken: num(p?.taken),
      deaths: num(p?.deaths),
      ...(Array.isArray(p?.damageSpells) ? { damageSpells: cleanSpells(p.damageSpells, MAX_BOSS_SPELLS) } : {}),
      ...(Array.isArray(p?.healingSpells) ? { healingSpells: cleanSpells(p.healingSpells, MAX_BOSS_SPELLS) } : {}),
      ...(Array.isArray(p?.takenFrom) ? { takenFrom: cleanSpells(p.takenFrom, MAX_BOSS_SPELLS) } : {}),
    })),
    ...(Array.isArray(b?.taken)
      ? {
          taken: (b.taken as Record<string, unknown>[]).slice(0, 15).map((h) => ({
            name: str(h?.name, 60),
            spell: str(h?.spell),
            amount: num(h?.amount),
            hits: num(h?.hits),
          })),
        }
      : {}),
    ...(Array.isArray(b?.kicks)
      ? {
          kicks: (b.kicks as Record<string, unknown>[]).slice(0, 40).map((k) => ({
            by: str(k?.by, 60),
            kind: k?.kind === "dispel" ? ("dispel" as const) : ("interrupt" as const),
            spell: typeof k?.spell === "string" ? str(k.spell) : null,
            target: typeof k?.target === "string" ? str(k.target) : null,
          })),
        }
      : {}),
  }));
  const deaths: RunDeath[] = (Array.isArray(o.deaths) ? o.deaths : []).slice(0, 200).map((d: Record<string, unknown>) => ({
    t: num(d?.t),
    name: str(d?.name, 60),
    killer: typeof d?.killer === "string" ? str(d.killer) : null,
    spell: typeof d?.spell === "string" ? str(d.spell) : null,
    boss: typeof d?.boss === "string" ? str(d.boss) : null,
    hits: (Array.isArray(d?.hits) ? d.hits : []).slice(0, 5).map((h: Record<string, unknown>) => ({
      dt: num(h?.dt),
      source: typeof h?.source === "string" ? str(h.source) : null,
      spell: str(h?.spell),
      amount: num(h?.amount),
    })),
  }));
  fixImpossibleHits({ group, bosses });
  return {
    key: str(o.key, 200),
    logger: { guid: str(logger.guid, 80), name: str(logger.name, 60), rawName: str(logger.rawName, 80) },
    instance: PART_OF[str(o.instance)] ?? str(o.instance),
    instanceId: num(o.instanceId),
    difficulty: num(o.difficulty),
    kind: runKind(PART_OF[str(o.instance)] ?? str(o.instance), o.kind === "raid" ? "raid" : "dungeon"),
    start,
    end,
    duration: num(o.duration) || end - start,
    kills: num(o.kills),
    group,
    bosses,
    deaths,
    ...(Array.isArray(o.rezzes)
      ? {
          rezzes: (o.rezzes as Record<string, unknown>[]).slice(0, 60).map((z) => ({
            t: num(z?.t),
            by: typeof z?.by === "string" ? str(z.by, 60) : null,
            who: str(z?.who, 60),
            spell: typeof z?.spell === "string" ? str(z.spell) : null,
            boss: typeof z?.boss === "string" ? str(z.boss) : null,
          })),
        }
      : {}),
  };
}

// The same run logged by more than one of us (2026-12-04, "different
// times even though it was same run makes no sense"): each client's log
// starts and stops at its own moment, so the copies differ by a minute or
// two. Runs at the same place, starting within 15 minutes, with a player
// in common are one run. The copy that saw the most - most bosses killed,
// then the longest - stands for it; the others are kept in alsoLoggedBy.
// Or their times overlap by a minute or more (2026-12-23: a log that only
// caught the last 11 minutes of an Upper Blackrock Spire counted as a run of
// its own, and as the fastest clear), if most of the group is the same: one
// log can hold two runs back to back with different groups.
const SAME_RUN_MS = 15 * 60 * 1000;
const OVERLAP_MS = 60 * 1000;
const sameTime = (a: RunRow, b: RunRow, inA: Set<string>, inB: Set<string>, overlapOnly: boolean) => {
  const [as, ae, bs, be] = [a.started_at, a.ended_at, b.started_at, b.ended_at].map((d) => Date.parse(d));
  if (!overlapOnly && Math.abs(as - bs) <= SAME_RUN_MS) return true;
  const shared = [...inA].filter((n) => inB.has(n)).length;
  return Math.min(ae, be) - Math.max(as, bs) >= OVERLAP_MS && shared * 2 > Math.max(inA.size, inB.size);
};

// `prefer` picks the copy to keep first (a character's own log on their page).
export function mergeSameRuns<T extends RunRow>(runs: T[], prefer?: (r: T) => boolean): (T & { alsoLoggedBy: T[] })[] {
  type Kept = T & { alsoLoggedBy: T[] };
  let kept: Kept[] = [];
  const members = (r: RunRow) => new Set((r.data?.group ?? []).map((p) => p.name?.toLowerCase()).filter(Boolean) as string[]);
  const better = (a: T, b: T) =>
    (prefer ? Number(prefer(a)) - Number(prefer(b)) : 0) || a.bosses_killed - b.bosses_killed || a.duration_s - b.duration_s;
  const placeOf = (r: RunRow) => wholePlace(placeName(r.instance));
  const same = (a: T, b: T) => {
    if (placeOf(a) !== placeOf(b)) return false;
    const [inA, inB] = [members(a), members(b)];
    // Two logs by one character are only the same run if their times overlap
    return [...inA].some((n) => inB.has(n)) && sameTime(a, b, inA, inB, a.character_id === b.character_id);
  };
  for (const r of runs) {
    // Every kept run this is a copy of: one log can tie two pieces of
    // another together (2026-12-23, a Hyjal raid counted twice)
    const hits = kept.filter((k) => same(k, r) || k.alsoLoggedBy.some((o) => same(o, r)));
    if (!hits.length) {
      kept.push({ ...r, alsoLoggedBy: [] });
      continue;
    }
    const copies = hits.flatMap((k) => {
      const { alsoLoggedBy, ...own } = k;
      return [own as unknown as T, ...alsoLoggedBy];
    });
    copies.push(r);
    const best = copies.reduce((a, b) => (better(b, a) > 0 ? b : a));
    const joined: Kept = { ...best, alsoLoggedBy: copies.filter((o) => o !== best) };
    kept = kept.flatMap((k) => (k === hits[0] ? [joined] : hits.includes(k) ? [] : [k]));
  }
  // The side of Stratholme by every copy's bosses: one log can miss some
  for (const k of kept) {
    if (k.alsoLoggedBy.length) k.instance = wingName(k.instance, [k, ...k.alsoLoggedBy].flatMap((r) => r.data?.bosses ?? []));
  }
  return kept;
}

// One run cut into back-to-back pieces (2026-12-04, "I think these are the
// same run but you seperated them"): before tray 2.2.69 a sub-zone change
// (Regrowth Vestibule inside The Shaper's Terrace) ended the run and began
// a new one, and a disconnect can still do it. Pieces from the same logger
// at the same place, each starting within 5 minutes of the last one's end,
// are one run: times, bosses, deaths and everyone's totals put together.
// The joined run keeps the first piece's id; `parts` lists every piece.
const SPLIT_GAP_S = 5 * 60;

function joinPlayers(a: RunPlayer, b: RunPlayer): RunPlayer {
  const sumSpells = (x: RunSpell[] = [], y: RunSpell[] = []) => {
    const m = new Map<string, RunSpell>();
    for (const s of [...x, ...y]) {
      const k = `${s.name}|${s.id ?? ""}`;
      const e = m.get(k);
      if (!e) m.set(k, { ...s });
      else {
        e.amount += s.amount;
        e.hits += s.hits;
        e.crits += s.crits;
        e.max = Math.max(e.max, s.max);
      }
    }
    return [...m.values()].sort((p, q) => q.amount - p.amount);
  };
  const consumables = { ...(a.consumables ?? {}) };
  for (const [k, v] of Object.entries(b.consumables ?? {})) consumables[k] = (consumables[k] ?? 0) + v;
  const active = a.active + b.active;
  const damage = a.damage + b.damage;
  const healing = a.healing + b.healing;
  return {
    ...a,
    isLogger: a.isLogger || b.isLogger,
    damage,
    healing,
    overheal: a.overheal + b.overheal,
    taken: a.taken + b.taken,
    deaths: a.deaths + b.deaths,
    interrupts: a.interrupts + b.interrupts,
    dispels: a.dispels + b.dispels,
    active,
    dps: Math.round(damage / Math.max(1, active)),
    hps: Math.round(healing / Math.max(1, active)),
    level: Math.max(a.level ?? 0, b.level ?? 0) || undefined,
    spells: a.spells || b.spells ? [...new Set([...(a.spells ?? []), ...(b.spells ?? [])])] : undefined,
    damageSpells: sumSpells(a.damageSpells, b.damageSpells),
    healingSpells: sumSpells(a.healingSpells, b.healingSpells),
    takenFrom: sumSpells(a.takenFrom, b.takenFrom),
    consumables: Object.keys(consumables).length ? consumables : undefined,
    firstSeen: a.firstSeen ?? b.firstSeen,
    lastSeen: b.lastSeen ?? a.lastSeen,
  };
}

function joinTwo<T extends RunRow>(a: T, b: T): T {
  const group = a.data.group.map((p) => ({ ...p }));
  for (const p of b.data.group ?? []) {
    const i = group.findIndex((g) => g.name?.toLowerCase() === p.name?.toLowerCase());
    if (i < 0) group.push({ ...p });
    else group[i] = joinPlayers(group[i], p);
  }
  const bosses = [...(a.data.bosses ?? []), ...(b.data.bosses ?? [])];
  const killed = new Set(bosses.filter((x) => x.kill).map((x) => x.name.toLowerCase()));
  const end = Date.parse(b.ended_at) > Date.parse(a.ended_at) ? b.ended_at : a.ended_at;
  return {
    ...a,
    ended_at: end,
    duration_s: Math.round((Date.parse(end) - Date.parse(a.started_at)) / 1000),
    kills: a.kills + b.kills,
    bosses_killed: killed.size,
    deaths: a.deaths + b.deaths,
    group_size: Math.max(a.group_size, b.group_size),
    data: {
      ...a.data,
      group,
      bosses,
      deaths: [...(a.data.deaths ?? []), ...(b.data.deaths ?? [])],
      feigns: a.data.feigns || b.data.feigns ? [...(a.data.feigns ?? []), ...(b.data.feigns ?? [])] : undefined,
      rezzes: a.data.rezzes || b.data.rezzes ? [...(a.data.rezzes ?? []), ...(b.data.rezzes ?? [])] : undefined,
      addon: a.data.addon || b.data.addon ? { ...(b.data.addon ?? {}), ...(a.data.addon ?? {}) } : undefined,
    },
  };
}

// Feign Death in runs logged before tray 2.2.70 (2026-12-04, "how about
// retroactively fixing feign deaths?"). The combat log reports Feign Death
// as a death; the tray drops it now by seeing the player act again, but
// older runs only kept the hits before each death. A real death always has
// its killing blow within a moment of it; a "death" with no hits at all,
// or whose last hit was 3+ seconds earlier, was a feign. (On 2026-12-04
// every real death in the data had a hit within 1.5s; Voodoo Skinner's 7
// feigns had none, or one 4-12s before.)
const FEIGN_GAP_S = 3;

// Damage from the world, not a creature (2026-12-04, "account for fall
// deaths too and seperate them from feign deaths"). The combat log's
// ENVIRONMENTAL_DAMAGE types; the tray records them as a hit with no
// source, so a fall death has its killing blow like any other.
const ENVIRONMENT: Record<string, string> = {
  falling: "fell to their death",
  drowning: "drowned",
  lava: "died in lava",
  fatigue: "died of fatigue",
  slime: "died in slime",
  fire: "burned to death",
};

// How an environmental death reads ("fell to their death"), else null
export function environmentDeath(d: RunDeath): string | null {
  const last = [...(d.hits ?? [])].sort((a, b) => b.dt - a.dt)[0];
  const spell = (last && !last.source ? last.spell : d.killer ? null : d.spell) ?? "";
  return ENVIRONMENT[spell.toLowerCase()] ?? null;
}

export function isFeignDeath(d: RunDeath): boolean {
  const hits = d.hits ?? [];
  // A fall, drowning or lava death is real whatever else hit them
  if (hits.some((h) => !h.source && ENVIRONMENT[h.spell?.toLowerCase() ?? ""] && h.dt > -FEIGN_GAP_S)) return false;
  if (!hits.length) return true;
  const last = Math.max(...hits.map((h) => h.dt));
  return last <= -FEIGN_GAP_S;
}

export function withoutFeignDeaths<T extends RunRow>(r: T): T {
  const deaths = r.data?.deaths ?? [];
  const feigns = deaths.filter(isFeignDeath);
  if (!feigns.length) return r;
  const per = new Map<string, number>();
  for (const d of feigns) per.set(d.name.toLowerCase(), (per.get(d.name.toLowerCase()) ?? 0) + 1);
  const bosses = (r.data.bosses ?? []).map((b) => {
    const inPull = feigns.filter((d) => d.t >= b.start && d.t <= b.start + b.duration + 1);
    if (!inPull.length) return b;
    return {
      ...b,
      players: b.players.map((p) => {
        const n = inPull.filter((d) => d.name.toLowerCase() === p.name?.toLowerCase()).length;
        return n ? { ...p, deaths: Math.max(0, p.deaths - n) } : p;
      }),
    };
  });
  return {
    ...r,
    deaths: Math.max(0, r.deaths - feigns.length),
    data: {
      ...r.data,
      deaths: deaths.filter((d) => !isFeignDeath(d)),
      feigns: [...(r.data.feigns ?? []), ...feigns],
      bosses,
      group: r.data.group.map((p) => {
        const n = per.get(p.name?.toLowerCase() ?? "") ?? 0;
        return n ? { ...p, deaths: Math.max(0, p.deaths - n) } : p;
      }),
    },
  };
}

// Returns newest first, like the pages' queries. Every page reads runs
// through here, so feign deaths are dropped here too.
export function joinSplitRuns<T extends RunRow>(runs: T[]): (T & { parts: string[] })[] {
  // Filed under the dungeon, not the wing the log named (lib PART_OF)
  const asc = runs.map(withoutFeignDeaths).map((r) => (r.instance && placeName(r.instance) !== r.instance ? { ...r, instance: placeName(r.instance) } : r)).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  const open = new Map<string, T & { parts: string[] }>();
  const out: (T & { parts: string[] })[] = [];
  for (const r of asc) {
    const k = `${r.character_id}|${placeName(r.instance)}`;
    const prev = open.get(k);
    const gap = prev ? (Date.parse(r.started_at) - Date.parse(prev.ended_at)) / 1000 : Infinity;
    if (prev && gap >= -60 && gap <= SPLIT_GAP_S && r.data && prev.data && sameVisit(r.instance, prev.data.bosses, r.data.bosses)) {
      const joined = { ...joinTwo(prev, r), parts: [...prev.parts, r.id] };
      out[out.indexOf(prev)] = joined;
      open.set(k, joined);
    } else {
      const own = { ...r, parts: [r.id] };
      out.push(own);
      open.set(k, own);
    }
  }
  // Which half of a split dungeon, once the pieces are together
  for (const r of out) r.instance = wingName(r.instance, r.data?.bosses);
  return out.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}
