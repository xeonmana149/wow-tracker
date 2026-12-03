// Dungeon and raid runs from the combat log - see sql/instance-runs.sql.
// The tray app's combatlog.js builds these; /api/runs stores them and the
// character page's Runs tab shows them.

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
};

export type RunBoss = {
  id: number;
  name: string;
  kill: boolean;
  start: number;
  duration: number;
  players: { name: string; damage: number; healing: number; taken: number; deaths: number }[];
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
    instance: str(o.instance),
    instanceId: num(o.instanceId),
    difficulty: num(o.difficulty),
    kind: o.kind === "raid" ? "raid" : "dungeon",
    start,
    end,
    duration: num(o.duration) || end - start,
    kills: num(o.kills),
    group,
    bosses,
    deaths,
  };
}
