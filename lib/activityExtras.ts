import type { SupabaseClient } from "@supabase/supabase-js";
import { logActivity } from "./activityLog";
import { statTime } from "./statHistory";

// Extra Activity feed events (2026-11-09, "I wish we had more stuff tracked
// like first completion of dungeons/raids and like pvp kills, the name of
// who killed you or who you killed with their level, class, name"):
//   - first dungeon/raid clears, from the game's Boss Kills statistics
//   - PvP kills and deaths, from the addon's PvP log (addon 1.9.5+)
//
// These go straight to activity_log via logActivity, NOT through
// importLogic's `events` array: that array is also bulk-inserted into the
// older activity_events table, whose `kind` CHECK constraint doesn't allow
// these kinds - one row it rejects would fail that whole batch.

type Character = { id: string; userId: string; name: string };

// ---------------------------------------------------------------------
// First dungeon / raid clears
// ---------------------------------------------------------------------
// The Statistics pane's "Boss Kills" category has one counter per dungeon
// or raid final boss, named like "Aku'mai kills (Blackfathom Deeps)", and
// "--" until the first kill. So a counter going from nothing to a number
// between two syncs is a first clear. A counter seen for the first time
// (a character's first sync, or a stat the addon only just started
// reporting) is treated as the starting point, not a clear - otherwise
// every boss already killed before this existed would flood the feed.

export const BOSS_KILLS_CATEGORY = "Boss Kills";

type Stat = { id: number; category: string; name: string; value: string };

function statNumber(value: string | null | undefined): number {
  const n = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

// "Edwin VanCleef Kills (Deadmines)" -> { boss, place }
function parseBossStat(name: string): { boss: string; place: string | null } {
  const m = /^(.*?)\s+kills\s*(?:\((.*)\))?\s*$/i.exec(name);
  return m ? { boss: m[1], place: m[2] ?? null } : { boss: name, place: null };
}

export function firstBossKillLabel(characterName: string, statName: string): string {
  const { boss, place } = parseBossStat(statName);
  return place
    ? `${characterName} cleared ${place} for the first time - ${boss} defeated!`
    : `${characterName} defeated ${boss} for the first time!`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

export function repeatBossKillLabel(characterName: string, statName: string, count: number): string {
  const { boss, place } = parseBossStat(statName);
  return place
    ? `${characterName} cleared ${place} for the ${ordinal(count)} time - ${boss} defeated!`
    : `${characterName} defeated ${boss} for the ${ordinal(count)} time!`;
}

// `previous` is what was stored for this character BEFORE this sync's
// statistics were saved (stat_id -> value). `statTimes` (addon 1.9.5+)
// dates the clear to the minute the addon saw the boss counter change;
// without it, the entry gets the sync time.
// Group members at a boss kill (addon 1.9.5+), for "with whom" on a first
// clear
export type BossGroupEntry = { t?: number; boss?: string; where?: string; members?: string[] };

// "A", "A and B", "A, B and C"
function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// The group for this boss: the addon's latest kill of a boss with the same
// name, no later than 10 minutes after the clear (when its time is known)
function groupFor(groups: BossGroupEntry[] | undefined, statName: string, at: string | null): string[] {
  if (!groups?.length) return [];
  const boss = parseBossStat(statName).boss.toLowerCase();
  const limit = at ? Date.parse(at) / 1000 + 600 : Infinity;
  const match = groups
    .filter((g) => g.boss?.toLowerCase() === boss && typeof g.t === "number" && g.t <= limit)
    .sort((a, b) => (b.t ?? 0) - (a.t ?? 0))[0];
  return (match?.members ?? []).filter((m) => typeof m === "string" && m);
}

export async function logFirstBossKills(
  supabase: SupabaseClient,
  character: Character,
  previous: Map<number, string>,
  stats: Stat[],
  statTimes?: Record<string, number>,
  bossGroups?: BossGroupEntry[]
): Promise<void> {
  for (const s of stats) {
    if (s.category !== BOSS_KILLS_CATEGORY) continue;
    if (!previous.has(s.id)) continue;
    const before = statNumber(previous.get(s.id));
    const now = statNumber(s.value);
    if (now <= before) continue;
    const at = statTime(statTimes, s.id);
    const group = groupFor(bossGroups, s.name, at);
    const withGroup = group.length ? ` With ${joinNames(group)}.` : "";
    // Repeat clears too (2026-11-09, "even repeat clears") - one entry per
    // sync with the new total, which also keeps every label unique
    const first = before <= 0;
    await logActivity(supabase, {
      userId: character.userId,
      characterId: character.id,
      characterName: character.name,
      kind: first ? "boss_first_kill" : "boss_clear",
      label: (first ? firstBossKillLabel(character.name, s.name) : repeatBossKillLabel(character.name, s.name, now)) + withGroup,
      createdAt: at ?? undefined,
    });
  }
}

// ---------------------------------------------------------------------
// Clears of dungeons the game keeps no statistic for
// ---------------------------------------------------------------------
// (2026-12-02, "I finished sunken city dungeon but still doesn't say that
// in activity"): Forever's own dungeons, such as The Drowned City, have no
// "Boss Kills" counter, so logFirstBossKills never sees them. The addon's
// bossGroups log has every boss kill with the instance name, so a run is
// rebuilt from that: kills in one place, in order, until a boss repeats,
// the place changes, or two hours pass. A run of 2+ bosses counts as a
// clear once it is over - another kill came after it, or its last kill is
// 30+ minutes old. Places a Boss Kills counter already covers are left to
// logFirstBossKills, so nothing is posted twice.
//
// bossGroups is resent every sync (the last 100 kills), so each run is
// checked against the feed by its time: a run already posted at that
// moment is skipped. First vs repeat comes from how many clears of that
// place the feed already holds, which stays right after old kills drop out
// of the addon's list.

const RUN_GAP_SECONDS = 2 * 60 * 60;
const RUN_DONE_SECONDS = 30 * 60;

type InstanceRun = { where: string; bosses: string[]; members: string[]; end: number };

export function instanceRuns(groups: BossGroupEntry[] | undefined, nowSeconds: number): InstanceRun[] {
  const kills = (groups ?? [])
    .filter((g) => typeof g.t === "number" && typeof g.boss === "string" && g.boss && typeof g.where === "string" && g.where)
    .sort((a, b) => (a.t as number) - (b.t as number));
  const runs: InstanceRun[] = [];
  let run: InstanceRun | null = null;
  for (const k of kills) {
    const t = k.t as number;
    const boss = k.boss as string;
    if (!run || run.where !== k.where || run.bosses.includes(boss) || t - run.end > RUN_GAP_SECONDS) {
      run = { where: k.where as string, bosses: [], members: [], end: t };
      runs.push(run);
    }
    run.bosses.push(boss);
    run.end = t;
    for (const m of k.members ?? []) if (typeof m === "string" && m && !run.members.includes(m)) run.members.push(m);
  }
  return runs.filter((r, i) => r.bosses.length >= 2 && (i < runs.length - 1 || nowSeconds - r.end >= RUN_DONE_SECONDS));
}

export function instanceClearLabel(characterName: string, run: InstanceRun, nth: number): string {
  const last = run.bosses[run.bosses.length - 1];
  const when = nth <= 1 ? "for the first time" : `for the ${ordinal(nth)} time`;
  const group = run.members.length ? ` With ${joinNames(run.members)}.` : "";
  return `${characterName} cleared ${run.where} ${when} - ${last} defeated!${group}`;
}

export async function logInstanceClears(
  supabase: SupabaseClient,
  character: Character,
  stats: Stat[],
  bossGroups?: BossGroupEntry[],
  nowSeconds: number = Math.floor(Date.now() / 1000)
): Promise<void> {
  // The counters and the addon can name a place differently: "Upper Blackrock
  // Spire" against "Blackrock Spire", "Shaper's Terrace" against "The
  // Shaper's Terrace". Those clears were posted twice until 2026-12-23, so a
  // run with a boss that has a counter counts as covered too.
  const plain = (s: string) => s.toLowerCase().replace(/^the /, "").trim();
  const counters = stats.filter((s) => s.category === BOSS_KILLS_CATEGORY).map((s) => parseBossStat(s.name));
  const places = counters.map((c) => c.place && plain(c.place)).filter((p): p is string => !!p);
  const bosses = new Set(counters.map((c) => plain(c.boss)));
  const covered = (r: InstanceRun) => {
    const where = plain(r.where);
    return places.some((p) => p === where || p.endsWith(` ${where}`)) || r.bosses.some((b) => bosses.has(plain(b)));
  };
  const runs = instanceRuns(bossGroups, nowSeconds).filter((r) => !covered(r));
  const byPlace = new Map<string, InstanceRun[]>();
  for (const r of runs) byPlace.set(r.where, [...(byPlace.get(r.where) ?? []), r]);
  for (const [where, placeRuns] of byPlace) {
    const { data, error } = await supabase
      .from("activity_log")
      .select("created_at")
      .eq("character_id", character.id)
      .in("kind", ["boss_first_kill", "boss_clear"])
      .like("label", `${character.name} cleared ${where} for the %`);
    if (error) throw new Error(error.message);
    const posted = new Set((data ?? []).map((row: { created_at: string }) => Date.parse(row.created_at)));
    let count = posted.size;
    for (const run of placeRuns) {
      if (posted.has(run.end * 1000)) continue;
      count += 1;
      await logActivity(supabase, {
        userId: character.userId,
        characterId: character.id,
        characterName: character.name,
        kind: count === 1 ? "boss_first_kill" : "boss_clear",
        label: instanceClearLabel(character.name, run, count),
        createdAt: new Date(run.end * 1000).toISOString(),
      });
    }
  }
}

// ---------------------------------------------------------------------
// Played time on level-ups, reputation milestones
// ---------------------------------------------------------------------

// 137400 -> "1d 14h", 19200 -> "5h 20m", 300 -> "5m"
export function formatPlayed(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

const STANDING_NAMES: Record<number, string> = {
  1: "Hated",
  2: "Hostile",
  3: "Unfriendly",
  4: "Neutral",
  5: "Friendly",
  6: "Honored",
  7: "Revered",
  8: "Exalted",
};
// Honored and up are worth a feed entry
const REPUTATION_MILESTONE_MIN = 6;

// A faction whose standing went up since the last sync, to Honored or
// better. A faction seen for the first time is a starting point, not a
// milestone. Dated at the sync - the game doesn't say when it happened.
export async function logReputationMilestones(
  supabase: SupabaseClient,
  character: Character,
  previous: Map<string, number>,
  reps: { name: string; standing: number; standingLabel?: string }[]
): Promise<void> {
  for (const rep of reps) {
    const before = previous.get(rep.name);
    if (typeof before !== "number" || rep.standing <= before || rep.standing < REPUTATION_MILESTONE_MIN) continue;
    const label = rep.standingLabel || STANDING_NAMES[rep.standing] || `standing ${rep.standing}`;
    await logActivity(supabase, {
      userId: character.userId,
      characterId: character.id,
      characterName: character.name,
      kind: "reputation_milestone",
      label: `${character.name} reached ${label} with ${rep.name}`,
    });
  }
}

// ---------------------------------------------------------------------
// PvP kills and deaths
// ---------------------------------------------------------------------

export type PvpLogEntry = {
  // Unix seconds, from the game client's clock
  t?: number;
  // kill / death: an enemy player. death_pve: a monster (name, level).
  // death_env: falling, drowning, lava... (env)
  // rare_kill (addon 1.9.6+): a rare mob your group killed - rank and the
  // name of whoever landed the killing blow
  kind: "kill" | "death" | "death_pve" | "death_env" | "rare_kill";
  rank?: string;
  // Whoever landed the killing blow (rare_kill, and kill from 1.9.10)
  killer?: string;
  // kill (1.9.10+): honor from the game's honor message, and the victim's
  // PvP rank title from it
  honor?: number;
  hkRank?: string;
  // Your own level when you died (1.9.11+), for the grey-mob note
  myLevel?: number;
  // Environmental damage type for death_env, e.g. "Falling", "Drowning"
  env?: string;
  name?: string;
  realm?: string;
  // -1 means "??" (10+ levels above you); missing means never seen
  level?: number;
  // The game's English tokens, e.g. "WARRIOR", "Scourge", "NightElf"
  class?: string;
  race?: string;
  zone?: string;
};

const RACE_NAMES: Record<string, string> = {
  Scourge: "Undead",
  NightElf: "Night Elf",
  BloodElf: "Blood Elf",
  VoidElf: "Void Elf",
  HighmountainTauren: "Highmountain Tauren",
  LightforgedDraenei: "Lightforged Draenei",
  DarkIronDwarf: "Dark Iron Dwarf",
  KulTiran: "Kul Tiran",
  ZandalariTroll: "Zandalari Troll",
  MagharOrc: "Mag'har Orc",
};

function raceName(token?: string): string | null {
  if (!token) return null;
  return RACE_NAMES[token] ?? token.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function className(token?: string): string | null {
  if (!token) return null;
  if (token === "DEATHKNIGHT") return "Death Knight";
  if (token === "DEMONHUNTER") return "Demon Hunter";
  return token.charAt(0) + token.slice(1).toLowerCase();
}

// "(lvl 24 Orc Warrior)", "(lvl ?? Undead Rogue)", or "" if nothing known
function describe(e: PvpLogEntry): string {
  const parts: string[] = [];
  if (typeof e.level === "number") parts.push(`lvl ${e.level < 0 ? "??" : e.level}`);
  const race = raceName(e.race);
  const cls = className(e.class);
  if (race) parts.push(race);
  if (cls) parts.push(cls);
  return parts.length ? ` (${parts.join(" ")})` : "";
}

const ENV_DEATHS: Record<string, string> = {
  Falling: "fell to their death",
  Drowning: "drowned",
  Fatigue: "died of fatigue",
  Lava: "burned to death in lava",
  Fire: "burned to death",
  Slime: "died in slime",
};

// The highest mob level that's grey (no XP) to you - the classic formula
function greyLevel(myLevel: number): number {
  if (myLevel <= 5) return 0;
  if (myLevel <= 39) return myLevel - Math.floor(myLevel / 10) - 5;
  return myLevel - Math.floor(myLevel / 5) - 1;
}

// withLevel false gives the wording from before 2026-11-27 (no "(lvl N)"
// after your name), so deaths already posted that way aren't posted again.
export function pvpLabel(characterName: string, e: PvpLogEntry, withLevel = true): string {
  const where = e.zone ? ` in ${e.zone}` : "";
  // Your own level when you died (2026-11-27)
  const me =
    withLevel && e.kind !== "kill" && e.kind !== "rare_kill" && typeof e.myLevel === "number" && e.myLevel > 0
      ? `${characterName} (lvl ${e.myLevel})`
      : characterName;
  if (e.kind === "death_env") {
    return `${me} ${(e.env && ENV_DEATHS[e.env]) || "died"}${where}`;
  }
  if (e.kind === "rare_kill") {
    const lvl = typeof e.level === "number" ? ` (lvl ${e.level < 0 ? "??" : e.level}${e.rank ? ` ${e.rank}` : ""})` : e.rank ? ` (${e.rank})` : "";
    const by = e.killer && e.killer !== characterName ? ` with ${e.killer} landing the killing blow` : "";
    return `${characterName} killed the rare ${e.name || "mob"}${lvl}${where}${by}`;
  }
  if (e.kind === "death_pve") {
    const lvl = typeof e.level === "number" ? ` (lvl ${e.level < 0 ? "??" : e.level})` : "";
    const grey =
      typeof e.level === "number" && e.level > 0 && typeof e.myLevel === "number" && e.level <= greyLevel(e.myLevel)
        ? " - a grey mob 💀"
        : "";
    return `${me} was killed by ${e.name || "something"}${lvl}${where}${grey}`;
  }
  const who = e.name || "an unknown player";
  if (e.kind === "kill") {
    const honor = typeof e.honor === "number" && e.honor > 0 ? ` for ${e.honor} honor` : "";
    const by = e.killer && e.killer !== characterName ? ` with ${e.killer} landing the killing blow` : "";
    return `${characterName} killed ${who}${describe(e)}${where}${honor}${by}`;
  }
  return `${me} was killed by ${who}${describe(e)}${where}`;
}

const PVP_KINDS: Record<PvpLogEntry["kind"], string> = {
  kill: "pvp_kill",
  death: "pvp_death",
  death_pve: "pve_death",
  death_env: "pve_death",
  rare_kill: "rare_kill",
};

// ---------------------------------------------------------------------
// Posting addon logs
// ---------------------------------------------------------------------
// The addon sends its whole recent log (PvP, Auction House, items) every
// sync, so each entry is matched against what's already posted for this
// character - same kind, time and text - and only new ones are logged.
// Matching on the text too means two different items from one trade (same
// second) are both kept.

// alt: an older wording of the same entry, counted as already posted
type NewEntry = { kind: string; label: string; t: number; alt?: string };

async function postNewEntries(
  supabase: SupabaseClient,
  character: Character,
  kinds: string[],
  entries: NewEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  const oldest = new Date(Math.min(...entries.map((e) => e.t)) * 1000).toISOString();
  const { data: existing, error } = await supabase
    .from("activity_log")
    .select("kind, label, created_at")
    .eq("character_id", character.id)
    .in("kind", kinds)
    .gte("created_at", oldest);
  if (error) {
    console.warn("postNewEntries: couldn't read existing entries:", error.message);
    return;
  }
  const keyOf = (kind: string, label: string, ms: number) => `${kind}|${Math.floor(ms / 1000)}|${label}`;
  const posted = new Set(
    (existing ?? []).map((r: { kind: string; label: string; created_at: string }) =>
      keyOf(r.kind, r.label, Date.parse(r.created_at))
    )
  );
  for (const e of entries) {
    const key = keyOf(e.kind, e.label, e.t * 1000);
    if (posted.has(key) || (e.alt !== undefined && posted.has(keyOf(e.kind, e.alt, e.t * 1000)))) continue;
    posted.add(key);
    await logActivity(supabase, {
      userId: character.userId,
      characterId: character.id,
      characterName: character.name,
      kind: e.kind,
      label: e.label,
      createdAt: new Date(e.t * 1000).toISOString(),
    });
  }
}

const hasTime = <T extends { t?: number }>(e: T): e is T & { t: number } => typeof e.t === "number" && e.t > 0;

export async function logPvpEvents(
  supabase: SupabaseClient,
  character: Character,
  entries: PvpLogEntry[]
): Promise<void> {
  const rows = entries
    .filter((e) => e.kind in PVP_KINDS && hasTime(e))
    .map((e) => ({
      kind: PVP_KINDS[e.kind],
      label: pvpLabel(character.name, e),
      alt: pvpLabel(character.name, e, false),
      t: e.t as number,
    }));
  await postNewEntries(supabase, character, ["pvp_kill", "pvp_death", "pve_death", "rare_kill"], rows);
}

// ---------------------------------------------------------------------
// Duels (2026-11-09)
// ---------------------------------------------------------------------
// From the addon's duelEvents (1.9.5+): every finished duel you were in.
// `opponent` is the other player's in-game name. Each entry also gets your
// running record against that opponent, counted from your earlier duel
// entries - e.g. "(3-1 vs Grimbash)".

export type DuelLogEntry = {
  t?: number;
  won?: boolean;
  // They ran out of range instead of losing the fight
  fled?: boolean;
  opponent?: string;
  zone?: string;
};

export function duelLabel(characterName: string, e: DuelLogEntry): string {
  const who = e.opponent || "someone";
  const where = e.zone ? ` in ${e.zone}` : "";
  if (e.won) return e.fled ? `${who} fled from a duel with ${characterName}${where}` : `${characterName} defeated ${who} in a duel${where}`;
  return e.fled ? `${characterName} fled from a duel with ${who}${where}` : `${characterName} lost a duel to ${who}${where}`;
}

export async function logDuelEvents(
  supabase: SupabaseClient,
  character: Character,
  entries: DuelLogEntry[]
): Promise<void> {
  const valid = entries.filter((e) => hasTime(e) && typeof e.won === "boolean" && e.opponent);
  if (valid.length === 0) return;

  // Every duel this character already has on record, for the running score
  const { data: history, error } = await supabase
    .from("activity_log")
    .select("label, created_at")
    .eq("character_id", character.id)
    .eq("kind", "duel");
  if (error) {
    console.warn("logDuelEvents: couldn't read earlier duels:", error.message);
    return;
  }
  const seen = new Set((history ?? []).map((r: { label: string; created_at: string }) => r.label.replace(/ \(\d+-\d+ vs .*\)$/, "") + "|" + Math.floor(Date.parse(r.created_at) / 1000)));
  const record = new Map<string, { w: number; l: number }>();
  const tally = (opponent: string, won: boolean) => {
    const r = record.get(opponent) ?? { w: 0, l: 0 };
    if (won) r.w++;
    else r.l++;
    record.set(opponent, r);
  };
  for (const r of history ?? []) {
    const m = / \((\d+)-(\d+) vs (.*)\)$/.exec(r.label);
    if (m) {
      const cur = record.get(m[3]);
      const w = Number(m[1]);
      const l = Number(m[2]);
      if (!cur || w + l > cur.w + cur.l) record.set(m[3], { w, l });
    }
  }

  for (const e of valid.sort((a, b) => (a.t as number) - (b.t as number))) {
    const base = duelLabel(character.name, e);
    const key = `${base}|${e.t}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tally(e.opponent as string, e.won as boolean);
    const r = record.get(e.opponent as string) as { w: number; l: number };
    await logActivity(supabase, {
      userId: character.userId,
      characterId: character.id,
      characterName: character.name,
      kind: "duel",
      label: `${base} (${r.w}-${r.l} vs ${e.opponent})`,
      createdAt: new Date((e.t as number) * 1000).toISOString(),
    });
  }
}

// ---------------------------------------------------------------------
// Mounts and riding (2026-12-28)
// ---------------------------------------------------------------------
// New mounts come from the addon's mountEvents (1.9.35+), which the game
// raises on the character that learned one. Riding skill is one of its
// statistics. Someone who already had Journeyman (epic mounts) at their
// first reading gets one post too, dated now and worded so it doesn't claim
// when they trained it; already having Apprentice is old news.

export type MountLogEntry = { t?: number; id?: number; name?: string };

async function postOnce(supabase: SupabaseClient, character: Character, kind: string, posts: { label: string; at?: string }[]): Promise<void> {
  if (!posts.length) return;
  const { data, error } = await supabase.from("activity_log").select("label").eq("character_id", character.id).eq("kind", kind);
  if (error) {
    console.warn(`${kind}: couldn't read earlier posts:`, error.message);
    return;
  }
  const seen = new Set((data ?? []).map((r: { label: string }) => r.label));
  for (const p of posts) {
    if (seen.has(p.label)) continue;
    seen.add(p.label);
    await logActivity(supabase, { userId: character.userId, characterId: character.id, characterName: character.name, kind, label: p.label, createdAt: p.at });
  }
}

export async function logNewMounts(supabase: SupabaseClient, character: Character, entries: MountLogEntry[]): Promise<void> {
  const posts = entries.flatMap((e) => (hasTime(e) && typeof e.name === "string" && e.name.trim() ? [{ label: `${character.name} got a new mount: ${e.name.trim().slice(0, 80)}`, at: new Date((e.t as number) * 1000).toISOString() }] : []));
  await postOnce(supabase, character, "mount_learned", posts);
}

export async function logRiding(supabase: SupabaseClient, character: Character, before: string | undefined, now: number, at: string | null): Promise<void> {
  const had = before === undefined ? null : Number(before) || 0;
  if (had !== null && had < 150 && now >= 75 && now > had) {
    const rank = now >= 150 ? "Journeyman Riding and can ride epic mounts" : had < 75 ? "Apprentice Riding" : null;
    if (rank) await postOnce(supabase, character, "riding_learned", [{ label: `${character.name} learned ${rank}`, at: at ?? undefined }]);
    return;
  }
  if (now < 150) return;
  const { data, error } = await supabase.from("activity_log").select("id").eq("character_id", character.id).eq("kind", "riding_learned").ilike("label", "%Journeyman Riding%").limit(1);
  if (error || data?.length) return;
  await postOnce(supabase, character, "riding_learned", [{ label: `${character.name} can ride epic mounts (Journeyman Riding)` }]);
}

// ---------------------------------------------------------------------
// Auction House sales and purchases (2026-11-09, "how about auction house
// tracking like big sales or big buys maybe 50 gold+?" / "list the item
// too")
// ---------------------------------------------------------------------
// From the addon's auctionEvents log (addon 1.9.5+), read from Auction
// House mail invoices. The addon logs every sale and purchase; only ones
// at or above AUCTION_MIN_COPPER reach the feed.

export const AUCTION_MIN_COPPER = 50 * 10000; // 50 gold

export type AuctionLogEntry = {
  // Unix seconds - when the mail arrived (worked out from its expiry)
  t?: number;
  kind: "sale" | "purchase";
  item?: string;
  count?: number;
  // The buyer (for a sale) or seller (for a purchase)
  player?: string;
  // Copper - the final auction price
  price?: number;
  // Item quality (4 epic, 5 legendary) when the client knew it
  quality?: number;
};

// 725000 -> "72g 50s", 500000 -> "50g"
export function formatGold(copper: number): string {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = copper % 100;
  const parts: string[] = [];
  if (g) parts.push(`${g.toLocaleString()}g`);
  if (s) parts.push(`${s}s`);
  if (c && !g) parts.push(`${c}c`);
  return parts.join(" ") || "0c";
}

const QUALITY_NAMES: Record<number, string> = { 4: "Epic", 5: "Legendary", 6: "Artifact" };

// "Thunderfury (Legendary)", "Runecloth x20" - quality only for epic+
function itemText(item: string | undefined, quality?: number, count?: number): string {
  const name = item || "an item";
  const qty = typeof count === "number" && count > 1 ? ` x${count}` : "";
  const q = typeof quality === "number" ? QUALITY_NAMES[quality] : undefined;
  return `${name}${qty}${q ? ` (${q})` : ""}`;
}

export function auctionLabel(characterName: string, e: AuctionLogEntry): string {
  const item = itemText(e.item, e.quality, e.count);
  const price = formatGold(e.price ?? 0);
  return e.kind === "sale"
    ? `${characterName} sold ${item} on the Auction House for ${price}${e.player ? ` to ${e.player}` : ""}`
    : `${characterName} bought ${item} from the Auction House for ${price}${e.player ? ` from ${e.player}` : ""}`;
}

// Posted when it's 50g+ or the item is epic or better
export async function logAuctionEvents(
  supabase: SupabaseClient,
  character: Character,
  entries: AuctionLogEntry[]
): Promise<void> {
  const rows = entries
    .filter(
      (e) =>
        (e.kind === "sale" || e.kind === "purchase") &&
        hasTime(e) &&
        typeof e.price === "number" &&
        (e.price >= AUCTION_MIN_COPPER || (typeof e.quality === "number" && e.quality >= 4))
    )
    .map((e) => ({
      kind: e.kind === "sale" ? "ah_sale" : "ah_purchase",
      label: auctionLabel(character.name, e),
      t: e.t as number,
    }));
  await postNewEntries(supabase, character, ["ah_sale", "ah_purchase"], rows);
}

// ---------------------------------------------------------------------
// Epic and legendary items (2026-11-09, "tracking when epics/legendaries
// are won in dungeon/raid/loot roll. or traded or crafted ... with the
// roll number too")
// ---------------------------------------------------------------------
// From the addon's itemEvents log (addon 1.9.5+), which only holds epic
// and better.

export type ItemLogEntry = {
  t?: number;
  // party_*: someone else in your group (addon 1.9.22+); `player` is who
  kind: "won" | "looted" | "crafted" | "trade_gave" | "trade_got" | "party_won" | "party_looted";
  item?: string;
  itemId?: number;
  quality?: number;
  count?: number;
  // Where it happened - the dungeon/raid name inside one, else the zone
  where?: string;
  // Loot rolls: your roll and its type (Need / Greed / Disenchant)
  roll?: number;
  rollType?: string;
  // Trades: who with
  player?: string;
};

const ITEM_KINDS: Record<ItemLogEntry["kind"], string> = {
  won: "item_won",
  looted: "item_looted",
  crafted: "item_crafted",
  trade_gave: "item_traded",
  trade_got: "item_traded",
  party_won: "item_won",
  party_looted: "item_looted",
};
export const ITEM_ACTIVITY_KINDS = ["item_won", "item_looted", "item_crafted", "item_traded"];

export function itemLabel(characterName: string, e: ItemLogEntry): string {
  const item = itemText(e.item, e.quality, e.count);
  const where = e.where ? ` in ${e.where}` : "";
  const who = e.player || "someone";
  switch (e.kind) {
    case "won": {
      const roll =
        typeof e.roll === "number" ? ` with a ${e.rollType ? `${e.rollType} ` : ""}roll of ${e.roll}` : "";
      return `${characterName} won ${item}${where}${roll}`;
    }
    case "looted":
      return `${characterName} looted ${item}${where}`;
    case "crafted":
      return `${characterName} crafted ${item}`;
    case "trade_got":
      return `${characterName} got ${item} from ${who} in a trade`;
    case "trade_gave":
      return `${characterName} traded ${item} to ${who}`;
    case "party_won": {
      const roll =
        typeof e.roll === "number" ? ` with a ${e.rollType ? `${e.rollType} ` : ""}roll of ${e.roll}` : "";
      return `${who} won ${item}${where}${roll} (in a group with ${characterName})`;
    }
    case "party_looted":
      return `${who} looted ${item}${where} (in a group with ${characterName})`;
  }
}

// The start every copy of a party member's epic shares, whoever's addon saw
// it: "Itchi won Thunderfury (Legendary)".
function partyLabelStart(e: ItemLogEntry): string {
  return `${e.player} ${e.kind === "party_won" ? "won" : "looted"} ${itemText(e.item, e.quality, e.count)}`;
}

// Party members' epics (2026-11-26, "also show friends' epics from party
// loot"). Skipped when the player is a character on the site - their own
// addon posts it - and when someone else in the same group already posted
// it within a few minutes, since every tracker in the group sees it.
async function newPartyEntries(supabase: SupabaseClient, entries: (ItemLogEntry & { t: number })[]) {
  const names = [...new Set(entries.map((e) => e.player as string))];
  const { data: tracked } = await supabase.from("characters").select("name").in("name", names);
  const known = new Set((tracked ?? []).map((r: { name: string }) => r.name.toLowerCase()));
  const out: (ItemLogEntry & { t: number })[] = [];
  for (const e of entries) {
    if (known.has((e.player as string).toLowerCase())) continue;
    const start = partyLabelStart(e);
    const { data: same } = await supabase
      .from("activity_log")
      .select("label")
      .eq("kind", ITEM_KINDS[e.kind])
      .gte("created_at", new Date((e.t - 300) * 1000).toISOString())
      .lte("created_at", new Date((e.t + 300) * 1000).toISOString())
      .like("label", start.replace(/[\\%_]/g, (c) => "\\" + c) + "%");
    if ((same ?? []).length > 0) continue;
    out.push(e);
  }
  return out;
}

export async function logItemEvents(
  supabase: SupabaseClient,
  character: Character,
  entries: ItemLogEntry[]
): Promise<void> {
  const valid = entries.filter(
    (e): e is ItemLogEntry & { t: number } =>
      e.kind in ITEM_KINDS && hasTime(e) && (typeof e.quality !== "number" || e.quality >= 4)
  );
  const isParty = (e: ItemLogEntry) => e.kind === "party_won" || e.kind === "party_looted";
  const mine = valid.filter((e) => !isParty(e));
  // Only the last week, so an old log isn't re-checked on every sync
  const weekAgo = Date.now() / 1000 - 7 * 86400;
  const party = valid.filter((e) => isParty(e) && typeof e.player === "string" && e.player && e.t > weekAgo);
  const kept = party.length ? await newPartyEntries(supabase, party) : [];
  const rows = [...mine, ...kept].map((e) => ({ kind: ITEM_KINDS[e.kind], label: itemLabel(character.name, e), t: e.t }));
  await postNewEntries(supabase, character, ITEM_ACTIVITY_KINDS, rows);
}
