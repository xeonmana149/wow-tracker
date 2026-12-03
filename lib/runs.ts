import { hasDungeonGuide } from "./foreverDungeons";

// Dungeon and raid runs from the combat log - see sql/instance-runs.sql.
// The tray app's combatlog.js builds these; /api/runs stores them and the
// character page's Runs tab shows them.

// Zones the log names separately that are part of one dungeon (2026-12-03,
// "regrowth vestibule is actually part of the shapers terrace"). Tray 2.2.69
// keeps them in one run; this files runs from older trays under the dungeon.
const PART_OF: Record<string, string> = { "Regrowth Vestibule": "The Shaper's Terrace" };

// Raid or dungeon by place, not group size (2026-12-03, "blackrock spire
// isnt a raid"): the tray calls any group over 5 a raid, so a 10-player
// Blackrock Spire came in as one. Places with a Wowhead dungeon guide are
// dungeons, these are raids, and only unknown places keep the tray's guess.
const RAIDS = new Set(
  ["Onyxia's Lair", "Onyxia", "Hyjal Summit", "Barrow Deeps", "Molten Core", "Blackwing Lair", "Zul'Gurub",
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

// The dungeon a zone belongs to, for runs stored before that (2026-12-03)
export function placeName(instance: string): string {
  return PART_OF[instance] ?? instance;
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

export type RunBoss = {
  id: number;
  name: string;
  kill: boolean;
  start: number;
  duration: number;
  players: { name: string; damage: number; healing: number; taken: number; deaths: number }[];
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

export function formatAmount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(0)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanSpells(v: unknown): RunSpell[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).map((s) => ({
    id: typeof s?.id === "number" ? s.id : null,
    name: str(s?.name),
    amount: num(s?.amount),
    hits: num(s?.hits),
    crits: num(s?.crits),
    max: num(s?.max),
    ...(typeof s?.pet === "string" ? { pet: str(s.pet, 60) } : {}),
  }));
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
const SAME_RUN_MS = 15 * 60 * 1000;

// `prefer` picks the copy to keep first (a character's own log on their page).
export function mergeSameRuns<T extends RunRow>(runs: T[], prefer?: (r: T) => boolean): (T & { alsoLoggedBy: T[] })[] {
  const kept: (T & { alsoLoggedBy: T[] })[] = [];
  const members = (r: RunRow) => new Set((r.data?.group ?? []).map((p) => p.name?.toLowerCase()).filter(Boolean) as string[]);
  const better = (a: T, b: T) =>
    (prefer ? Number(prefer(a)) - Number(prefer(b)) : 0) || a.bosses_killed - b.bosses_killed || a.duration_s - b.duration_s;
  for (const r of runs) {
    const place = placeName(r.instance);
    const mine = members(r);
    const at = Date.parse(r.started_at);
    const i = kept.findIndex(
      (k) =>
        k.character_id !== r.character_id &&
        placeName(k.instance) === place &&
        Math.abs(Date.parse(k.started_at) - at) <= SAME_RUN_MS &&
        [...members(k)].some((n) => mine.has(n))
    );
    if (i < 0) {
      kept.push({ ...r, alsoLoggedBy: [] });
      continue;
    }
    const k = kept[i];
    if (better(r, k as T) > 0) {
      const { alsoLoggedBy, ...old } = k;
      kept[i] = { ...r, alsoLoggedBy: [...alsoLoggedBy, old as unknown as T] };
    } else {
      k.alsoLoggedBy.push(r);
    }
  }
  return kept;
}
