// Server-only. Each player's cosmetics, one small file per account in the
// market bucket (looks/<user id>.json), and what each has unlocked.
// Unlocking is checked when a choice is saved, and it's kept after that.

import "server-only";
import { TIER_RANK, tierDescription, tierLabel, tierThresholds, type AchievementTier } from "./achievements";
import { competitionData, competitions } from "./competitions";
import { pastMvps } from "./groupHistory";
import { cleanLook, LOOKS, PARTS, PLAIN, type AllLooks, type Look, type LookPart, type MyLooks, type Need } from "./looks";
import { getJsonOrThrow, listFiles, putJson } from "./marketStore";
import { loadBestParses } from "./parseBoard";
import { rareDrops } from "./rareDrops";
import { summarizeBosses } from "./runBosses";
import { isRaid } from "./runs";
import { stableCache } from "./stableCache";
import { supabaseAdmin } from "./supabaseAdmin";

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const file = (user: string) => `looks/${user}.json`;
const KEEP_MS = 60_000;

async function read(user: string): Promise<Look> {
  const f = (await getJsonOrThrow(file(user))) as { v: 1; look: unknown } | null;
  return (f && cleanLook(f.look)) ?? PLAIN;
}

let all: { at: number; data: Promise<AllLooks> } | null = null;
export function allLooks(fresh = false): Promise<AllLooks> {
  if (!fresh && all && Date.now() - all.at < KEEP_MS) return all.data;
  const entry = { at: Date.now(), data: loadAll() };
  all = entry;
  entry.data.catch(() => {
    if (all === entry) all = null;
  });
  return entry.data;
}

async function loadAll(): Promise<AllLooks> {
  const files = await listFiles("looks");
  if (!files) throw new Error("couldn't list the looks");
  const users = files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  if (!users.length) return { looks: {}, chars: {} };
  // Private accounts and hidden characters keep theirs to themselves
  const [saved, { data, error }] = await Promise.all([
    Promise.all(users.map(async (u) => [u, await read(u)] as const)),
    supabaseAdmin.from("characters").select("id, user_id, profiles!user_id(profile_visibility)").eq("hidden", false).in("user_id", users),
  ]);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as { id: string; user_id: string; profiles: { profile_visibility: string | null } | null }[]).filter((c) => c.profiles && c.profiles.profile_visibility !== "private");
  const shown = new Set(rows.map((c) => c.user_id));
  const looks = Object.fromEntries(saved.filter(([u, l]) => shown.has(u) && PARTS.some((p) => l[p])));
  return { looks, chars: Object.fromEntries(rows.filter((c) => looks[c.user_id]).map((c) => [c.id, c.user_id])) };
}

type Facts = { skills: Map<string, number>; crafts: number; badges: Set<string>; tiers: Map<string, number>; sixties: number; raid: number; parse: number; luck: number; mvps: number; weeks: number; whole: boolean };

async function facts(user: string, chars: { id: string; name: string; level: number }[]): Promise<Facts> {
  let whole = true;
  const quiet = <T,>(what: string, p: Promise<T>, none: T) =>
    p.catch((e) => {
      console.error(`looks ${what}:`, e);
      whole = false;
      return none;
    });
  const [{ data, error }, week, parses, drops, comp, mvps, skills] = await Promise.all([
    supabaseAdmin.from("achievements").select("kind, tier").in("character_id", chars.map((c) => c.id)).limit(1000),
    quiet("runs", competitionData(), null),
    quiet("parses", loadBestParses(), null),
    quiet("drops", rareDrops(), []),
    quiet("competitions", competitions(), null),
    quiet("mvps", pastMvps(), []),
    quiet("profession skills", (async () => {
      const best = new Map<string, number>();
      if (!chars.length) return { best, crafts: 0 };
      const { data: rows, error: skillError } = await supabaseAdmin
        .from("character_professions").select("character_id, profession, skill")
        .in("character_id", chars.map((c) => c.id));
      if (skillError) throw skillError;
      const each = new Map<string, number>();
      for (const { character_id, profession, skill } of rows ?? []) {
        if (profession && (skill ?? 0) >= 300) each.set(character_id, (each.get(character_id) ?? 0) + 1);
        if (profession && typeof skill === "number") best.set(profession, Math.max(best.get(profession) ?? 0, skill));
      }
      return { best, crafts: Math.max(0, ...each.values()) };
    })(), { best: new Map<string, number>(), crafts: 0 }),
  ]);
  if (error) throw new Error(error.message);
  if (parses && !parses.whole) whole = false;
  const badges = new Set<string>();
  const tiers = new Map<string, number>();
  for (const a of data as { kind: string; tier: AchievementTier | null }[]) {
    if (a.tier) tiers.set(a.kind, Math.max(tiers.get(a.kind) ?? 0, TIER_RANK[a.tier]));
    else badges.add(a.kind);
  }
  const mine = new Set(chars.map((c) => low(c.name)));
  const bosses = new Set<string>();
  for (const r of week?.runs ?? [])
    if (isRaid(r) && [r, ...r.alsoLoggedBy].some((l) => l.data.group.some((p) => mine.has(low(p.name)))))
      for (const b of summarizeBosses(r)) if (b.attempts.some((a) => a.kill)) bosses.add(b.name);
  return {
    skills: skills.best,
    crafts: skills.crafts,
    badges,
    tiers,
    sixties: chars.filter((c) => c.level >= 60).length,
    raid: bosses.size,
    parse: Math.max(0, ...(parses?.all ?? []).filter((p) => mine.has(low(p.player))).map((p) => p.percent)),
    luck: Math.min(Infinity, ...drops.filter((d) => d.chance && mine.has(low(d.who.name))).map((d) => d.chance!)),
    mvps: mvps.filter((m) => m.who.includes(user)).length,
    weeks: (comp?.weeks ?? []).filter((w) => w.over && w.standings.some((s) => s.player === user && s.place === 1 && s.points > 0)).length,
    whole,
  };
}

const BADGE = { legendary_item: "Acquire a legendary item", top_pvp_rank: "Reach PvP rank 14", level_30: "Reach level 30", max_level: "Reach level 60", maxed_profession: "Max out a profession", founding_member: "Be a Founding Member", gravity_challenged: "Die from falling 10 times on one character", standing_in_fire: "Die to fire or lava 10 times on one character", cant_swim: "Drown 10 times on one character", identity_crisis: "Reset talents 10 times on one character", quitter: "Abandon 25 quests on one character" };

// Whether it's unlocked, and what it takes, with how far along they are
function check(n: Need, f: Facts): [boolean, string] {
  switch (n.by) {
    case "profession": {
      const value = f.skills.get(n.profession) ?? 0;
      return [value >= n.n, "Reach " + n.n + " " + n.profession + " (best recorded " + value + ")"];
    }
    case "crafts":
      return [f.crafts >= n.n, `Get ${n.n} professions to 300 on one character (best so far ${f.crafts})`];
    case "badge":
      return [f.badges.has(n.kind), BADGE[n.kind]];
    case "tier": {
      const at = tierThresholds(n.kind).find((t) => t.tier === n.tier);
      const what = tierDescription(n.kind).replace(/\.$/, "");
      return [(f.tiers.get(n.kind) ?? -1) >= TIER_RANK[n.tier], `${n.tier} ${tierLabel(n.kind)}: ${what}${at ? ` (${at.value.toLocaleString("en-US")})` : ""}`];
    }
    case "sixties":
      return [f.sixties >= n.n, `Have ${n.n} characters at level 60 (${Math.min(f.sixties, n.n)} so far)`];
    case "raid":
      return [f.raid >= n.n, `Beat ${n.n} different raid bosses on logged runs (${Math.min(f.raid, n.n)} so far)`];
    case "parse":
      return [f.parse >= n.n, `Get a ${n.n} parse on a raid boss${f.parse ? ` (best is ${Math.floor(f.parse)})` : ""}${f.whole || f.parse >= n.n ? "" : ". Warcraft Logs isn't answering right now, so this may be behind"}`];
    case "lucky":
      return [f.luck <= n.n, `Win a drop with a ${n.n}% chance or less on a logged run`];
    case "mvp":
      return [f.mvps > 0, "Be MVP of a week"];
    case "champion":
      return [f.weeks > 0, "Win a week of the Weekly Competitions"];
  }
}

type Unlocked = Omit<MyLooks, "look"> & { whole: boolean };
const known = new Map<string, { at: number; f: Promise<Unlocked> }>();
function unlocked(user: string): Promise<Unlocked> {
  const had = known.get(user);
  if (had && Date.now() - had.at < 5 * KEEP_MS) return had.f;
  const f = (async () => {
    const [{ data: chars, error }, { data: profile, error: e2 }] = await Promise.all([
      supabaseAdmin.from("characters").select("id, name, level, class, character_type").eq("user_id", user),
      supabaseAdmin.from("profiles").select("display_name").eq("id", user).maybeSingle(),
    ]);
    if (error || e2) throw new Error((error ?? e2)!.message);
    const list = [...(chars ?? [])].sort((a, b) => Number(b.character_type === "Main") - Number(a.character_type === "Main") || b.level - a.level);
    const got = await facts(user, list);
    const open = { title: [], frame: [], color: [] } as Record<LookPart, string[]>;
    const how = { title: {}, frame: {}, color: {} } as Record<LookPart, Record<string, string>>;
    for (const p of PARTS)
      for (const o of LOOKS[p]) {
        const [ok, text] = check(o.need, got);
        if (ok) open[p].push(o.key);
        how[p][o.key] = text;
      }
    return { me: user, name: profile?.display_name ?? "Unknown", main: list[0] ? { id: list[0].id, cls: list[0].class } : null, open, how, at: Date.now(), whole: got.whole };
  })();
  const entry = { at: Date.now(), f };
  known.set(user, entry);
  f.catch(() => known.get(user) === entry && known.delete(user));
  return f;
}

// Working it out takes seconds, so the last answer is kept for every server
// copy and shown at once; `at` tells the page when to ask for a fresh one.
// The second argument is the list itself, so a new cosmetic isn't missed.
const savedUnlocks = stableCache(
  "unlocks-1",
  async (user: string, list: string) => {
    const u = await unlocked(user);
    if (!u.whole || !list) throw new Error("some of the unlocks couldn't be checked"); // not saved
    return u;
  },
  10 * 60
);

export async function myLooks(user: string, fresh = false): Promise<MyLooks> {
  const [u, look] = await Promise.all([fresh ? unlocked(user) : savedUnlocks(user, JSON.stringify(LOOKS)).catch(() => unlocked(user)), read(user)]);
  // Something they already wear stays theirs
  const open = { ...u.open };
  for (const p of PARTS) if (look[p] && !open[p].includes(look[p]!)) open[p] = [...open[p], look[p]!];
  return { me: u.me, name: u.name, main: u.main, how: u.how, at: u.at, open, look };
}

export async function saveLook(user: string, look: Look): Promise<string | null> {
  const locked = (m: MyLooks) => PARTS.find((p) => look[p] && !m.open[p].includes(look[p]!));
  // The kept answer can be behind on something just unlocked
  const p = locked(await myLooks(user)) && locked(await myLooks(user, true));
  if (p) return `You haven't unlocked that ${p === "color" ? "name colour" : p} yet.`;
  await putJson(file(user), { v: 1, look });
  all = null;
  return null;
}
