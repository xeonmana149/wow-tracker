// Server-only. Each player's cosmetics, one small file per account in the
// market bucket (looks/<user id>.json) holding the account's look and each
// character's, and what each has unlocked.
// Unlocking is checked when a choice is saved, and it's kept after that.

import "server-only";
import { TIER_RANK, tierDescription, tierLabel, tierThresholds, type AchievementTier } from "./achievements";
import { competitionData, competitions } from "./competitions";
import { gearScoresFor } from "./gearScores";
import { lastMvp, pastMvps } from "./groupHistory";
import { cleanLook, LOOKS, optionsFor, PARTS, partsFor, PLAIN, wears, type AllLooks, type Look, type LookPart, type MyLooks, type Need, type Wearer } from "./looks";
import { getGzJson, getJsonOrThrow, listFiles, putGzJson, putJson } from "./marketStore";
import { loadBestParses } from "./parseBoard";
import { rareDrops } from "./rareDrops";
import { summarizeBosses } from "./runBosses";
import { isRaid } from "./runs";
import { supabaseAdmin } from "./supabaseAdmin";

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const file = (user: string) => `looks/${user}.json`;
const KEEP_MS = 60_000;

// first: from before characters had their own. The main keeps wearing it.
type Saved = { look: Look; chars: Record<string, Look>; first: Look | null };
async function read(user: string): Promise<Saved> {
  const f = (await getJsonOrThrow(file(user))) as { look?: unknown; chars?: unknown } | null;
  const chars: Record<string, Look> = {};
  for (const [id, l] of Object.entries((f?.chars ?? {}) as Record<string, unknown>)) {
    const look = cleanLook(l);
    if (look) chars[id] = { ...look, color: null };
  }
  const look = cleanLook(f?.look) ?? PLAIN;
  const title = optionsFor("character", "title").some((o) => o.key === look.title);
  return {
    look: { ...PLAIN, frame: look.frame, color: look.color },
    chars,
    first: f?.chars ? null : { ...look, color: null, title: title ? look.title : null },
  };
}
const charLook = (s: Saved, id: string, main: boolean) => s.chars[id] ?? (main ? s.first : null) ?? PLAIN;
type Ranked = { character_type: string | null; level: number };
const mainFirst = (a: Ranked, b: Ranked) => Number(b.character_type === "Main") - Number(a.character_type === "Main") || b.level - a.level;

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
  // Private accounts and hidden characters keep theirs to themselves
  const [saved, { data, error }, mvp] = await Promise.all([
    Promise.all(users.map(async (u) => [u, await read(u)] as const)),
    supabaseAdmin.from("characters").select("id, user_id, class, level, character_type, profiles!user_id(profile_visibility)").eq("hidden", false),
    lastMvp().catch((e) => {
      console.error("looks mvp:", e);
      return [] as string[];
    }),
  ]);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as (Ranked & { id: string; user_id: string; class: string; profiles: { profile_visibility: string | null } | null })[]).filter((c) => c.profiles && c.profiles.profile_visibility !== "private");
  const gear = await gearScoresFor(rows).catch((e) => {
    console.error("looks gear:", e);
    return {};
  });
  const shown = new Set(rows.map((c) => c.user_id));
  const by = new Map(saved);
  const mains = new Map<string, string>();
  for (const c of [...rows].sort(mainFirst)) if (!mains.has(c.user_id)) mains.set(c.user_id, c.id);
  return {
    looks: Object.fromEntries(saved.flatMap(([u, l]) => (shown.has(u) && wears(l.look) ? [[u, l.look]] : []))),
    chars: Object.fromEntries(rows.flatMap((c) => {
      const s = by.get(c.user_id);
      const look = s && charLook(s, c.id, mains.get(c.user_id) === c.id);
      return look && wears(look) ? [[c.id, look]] : [];
    })),
    gear,
    mvp: mvp.flatMap((u) => (shown.has(u) ? [u, mains.get(u)!] : [])),
  };
}

type Facts = { skills: Map<string, number>; crafts: number; badges: Set<string>; tiers: Map<string, number>; sixties: number; raid: number; parse: number; luck: number; mvps: number; weeks: number; whole: boolean };

type Char = { id: string; name: string; level: number; class: string };
// What some of the player's characters have done: all of them for the account,
// one for a character
async function factsFor(user: string, chars: Char[]): Promise<(some: Char[]) => Facts> {
  let whole = true;
  const quiet = <T,>(what: string, p: Promise<T>, none: T) =>
    p.catch((e) => {
      console.error(`looks ${what}:`, e);
      whole = false;
      return none;
    });
  const ids = chars.map((c) => c.id);
  type SkillRow = { character_id: string; profession: string | null; skill: number | null };
  const [{ data, error }, week, parses, drops, comp, mvps, skills] = await Promise.all([
    supabaseAdmin.from("achievements").select("character_id, kind, tier").in("character_id", ids).limit(1000),
    quiet("runs", competitionData(), null),
    quiet("parses", loadBestParses(), null),
    quiet("drops", rareDrops(), []),
    quiet("competitions", competitions(), null),
    quiet("mvps", pastMvps(), []),
    quiet("profession skills", (async () => {
      const { data: rows, error: skillError } = await supabaseAdmin.from("character_professions").select("character_id, profession, skill").in("character_id", ids);
      if (skillError) throw skillError;
      return (rows ?? []) as SkillRow[];
    })(), [] as SkillRow[]),
  ]);
  if (error) throw new Error(error.message);
  if (parses && !parses.whole) whole = false;
  const raids = (week?.runs ?? []).filter(isRaid).map((r) => ({
    who: new Set([r, ...r.alsoLoggedBy].flatMap((l) => l.data.group.map((p) => low(p.name)))),
    beaten: summarizeBosses(r).filter((b) => b.attempts.some((a) => a.kill)).map((b) => b.name),
  }));

  return (some) => {
    const own = new Set(some.map((c) => c.id));
    const mine = new Set(some.map((c) => low(c.name)));
    const best = new Map<string, number>();
    const each = new Map<string, number>();
    for (const { character_id, profession, skill } of skills) {
      if (!own.has(character_id) || !profession || typeof skill !== "number") continue;
      if (skill >= 300) each.set(character_id, (each.get(character_id) ?? 0) + 1);
      best.set(profession, Math.max(best.get(profession) ?? 0, skill));
    }
    const badges = new Set<string>();
    const tiers = new Map<string, number>();
    for (const a of data as { character_id: string; kind: string; tier: AchievementTier | null }[]) {
      if (!own.has(a.character_id)) continue;
      if (a.tier) tiers.set(a.kind, Math.max(tiers.get(a.kind) ?? 0, TIER_RANK[a.tier]));
      else badges.add(a.kind);
    }
    return {
      skills: best,
      crafts: Math.max(0, ...each.values()),
      badges,
      tiers,
      // Things the player did across characters count for each character at
      // 60, or for the main one
      sixties: some.some((c) => c.level >= 60) ? chars.filter((c) => c.level >= 60).length : 0,
      raid: new Set(raids.flatMap((r) => ([...mine].some((n) => r.who.has(n)) ? r.beaten : []))).size,
      parse: Math.max(0, ...(parses?.all ?? []).filter((p) => mine.has(low(p.player))).map((p) => p.percent)),
      luck: Math.min(Infinity, ...drops.filter((d) => d.chance && mine.has(low(d.who.name))).map((d) => d.chance!)),
      mvps: !own.has(chars[0]?.id) ? 0 : mvps.filter((m) => m.who.includes(user)).length,
      weeks: !own.has(chars[0]?.id) ? 0 : (comp?.weeks ?? []).filter((w) => w.over && w.standings.some((s) => s.player === user && s.place === 1 && s.points > 0)).length,
      whole,
    };
  };
}

const BADGE = { legendary_item: "Acquire a legendary item", top_pvp_rank: "Reach PvP rank 14", level_10: "Reach level 10", level_20: "Reach level 20", level_30: "Reach level 30", max_level: "Reach level 60", maxed_profession: "Max out a profession", founding_member: "Be a Founding Member", gravity_challenged: "Die from falling 10 times on one character", standing_in_fire: "Die to fire or lava 10 times on one character", cant_swim: "Drown 10 times on one character", identity_crisis: "Reset talents 10 times on one character", quitter: "Abandon 25 quests on one character" };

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

type Unlocked = { at: number; me: string; wearers: Omit<Wearer, "look">[]; whole: boolean };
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
    const list = [...(chars ?? [])].sort(mainFirst);
    const of = await factsFor(user, list);
    const wearer = (kind: Wearer["kind"], id: string, name: string, some: Char[]): Omit<Wearer, "look"> => {
      const got = of(some);
      const open = { title: [], frame: [], color: [] } as Record<LookPart, string[]>;
      const how = { title: {}, frame: {}, color: {} } as Record<LookPart, Record<string, string>>;
      for (const p of partsFor(kind))
        for (const o of optionsFor(kind, p)) {
          const [ok, text] = check(o.need, got);
          if (ok) open[p].push(o.key);
          how[p][o.key] = kind === "account" ? text : text.replace(/ on one character\b/, "");
        }
      return { id, kind, name, pic: some[0] ? { id: some[0].id, cls: some[0].class } : null, open, how };
    };
    return {
      me: user,
      wearers: [wearer("account", user, profile?.display_name ?? "Unknown", list), ...list.map((c) => wearer("character", c.id, c.name, [c]))],
      at: Date.now(),
      whole: of([]).whole,
    };
  })();
  const entry = { at: Date.now(), f };
  known.set(user, entry);
  f.catch(() => known.get(user) === entry && known.delete(user));
  return f;
}

// Working it out takes seconds, or much longer when Warcraft Logs won't
// answer, so each account's last complete answer is a small file, shown at
// once. `at` tells the page when to ask for a fresh one. An incomplete check
// is never saved, and only adds to what was known. `list` is the cosmetics
// themselves, so a new one isn't missed.
const LIST = JSON.stringify(LOOKS);
type Kept = { list: string; u: Unlocked };
const keptFile = (user: string) => `unlocks/${user}.json.gz`;

async function unlocks(user: string, fresh: boolean): Promise<Unlocked> {
  const kept = await getGzJson<Kept>(keptFile(user));
  const last = kept?.list === LIST ? kept.u : null;
  if (last && !fresh) return last;
  const u = await unlocked(user);
  if (u.whole) {
    if (!last || last.at < u.at) await putGzJson(keptFile(user), { list: LIST, u } satisfies Kept).catch((e) => console.error(`unlocks: ${e}`));
    return u;
  }
  if (!last) return u;
  const wearers = u.wearers.map((w) => {
    const was = last.wearers.find((x) => x.id === w.id);
    if (!was) return w;
    const open = { ...w.open };
    const how = { ...w.how };
    for (const p of PARTS) {
      const more = was.open[p].filter((k) => !open[p].includes(k));
      open[p] = [...open[p], ...more];
      how[p] = { ...how[p], ...Object.fromEntries(more.map((k) => [k, was.how[p][k]])) };
    }
    return { ...w, open, how };
  });
  return { ...u, wearers };
}

export async function myLooks(user: string, fresh = false): Promise<MyLooks> {
  const [u, saved] = await Promise.all([unlocks(user, fresh), read(user)]);
  return {
    me: u.me,
    at: u.at,
    wearers: u.wearers.map((w, i): Wearer => {
      const look = w.kind === "account" ? saved.look : charLook(saved, w.id, i === 1);
      // Something already worn stays theirs
      const open = { ...w.open };
      for (const p of PARTS) if (look[p] && !open[p].includes(look[p]!)) open[p] = [...open[p], look[p]!];
      return { ...w, open, look };
    }),
  };
}

// id: the account's or one of its characters'
export async function saveLook(user: string, id: string, look: Look): Promise<string | null> {
  const kind = id === user ? "account" : "character";
  const wrong = PARTS.find((p) => look[p] && !optionsFor(kind, p).some((o) => o.key === look[p]));
  if (wrong) return kind === "account" ? "Titles are for your characters now. Refresh the page to pick one." : "A character can't wear that one.";
  const find = (m: MyLooks) => m.wearers.find((w) => w.id === id);
  const locked = (m: MyLooks) => PARTS.find((p) => look[p] && !find(m)?.open[p].includes(look[p]!));
  // The kept answer can be behind on something just unlocked, or a new character
  let m = await myLooks(user);
  if (!find(m) || locked(m)) m = await myLooks(user, true);
  if (!find(m)) return "That isn't one of your characters.";
  const p = locked(m);
  if (p) return `${kind === "account" ? "You haven't" : `${find(m)!.name} hasn't`} unlocked that ${p === "color" ? "name colour" : p} yet.`;
  const now = m.wearers.map((w) => (w.id === id ? { ...w, look } : w));
  await putJson(file(user), { v: 2, look: now[0].look, chars: Object.fromEntries(now.slice(1).flatMap((w) => (wears(w.look) ? [[w.id, w.look]] : []))) });
  all = null;
  return null;
}
