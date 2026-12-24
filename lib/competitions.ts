// Server-only. Weekly competitions between the players here (2026-12-23,
// from the site review). Nothing is entered by hand or stored: each week is
// worked out from the runs, the game's own statistics (kept each time they
// change, lib/statHistory.ts) and the collection log.
//
// A player is an account: all their characters count together. Points: one
// for placing, and one more for each player beaten, so a win against nobody
// isn't worth the same as a win against everybody.

import "server-only";
import { parseStatNumber } from "./achievements";
import { collectionLog, haveOf, placeItems } from "./collectionLog";
import type { Competition, Entry, Player, Standing, WeekResult } from "./competitionTypes";
import { deliveredSince } from "./craftRequests";
import { bossName, isBossPull } from "./foreverDungeons";
import { MAX_LEVEL } from "./progress";
import { clearsByPlace } from "./runRecords";
import { reviewRuns, type ReviewRun } from "./runReview";
import { roleIn } from "./runRole";
import { formatDuration } from "./runs";
import { stableCache } from "./stableCache";
import { supabase } from "./supabase";
import { addWeeks, weekOf, weekStart } from "./weeks";

// The first full week with runs and loot recorded
export const FIRST_WEEK = "2026-12-07";

const GOLD: Record<number, string> = { 333: "looted", 921: "vendors", 326: "quests", 919: "auctions" };
export const FISH = 1518;
const SKILLS: Record<number, string> = {
  1524: "Cooking", 281: "First Aid", 1519: "Fishing", 1527: "Alchemy", 1532: "Blacksmithing", 1535: "Enchanting", 1544: "Engineering",
  1538: "Herbalism", 1539: "Inscription", 1536: "Leatherworking", 1537: "Mining", 1541: "Skinning", 1542: "Tailoring",
};
// The game's statistics the MVP score adds to those (lib/mvp.ts)
export const STAT = { gold: Object.keys(GOLD).map(Number), honor: [588], epics: [342], quests: [98] };
const STATS = [...Object.keys(GOLD), String(FISH), ...Object.keys(SKILLS), ...STAT.honor, ...STAT.epics, ...STAT.quests].map(Number);

// Improvement needs something to compare with
const MIN_KILL_S = 10;
const MIN_BEFORE = 2;
const MIN_KILLS = 3;

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const median = (l: number[]) => {
  const s = [...l].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

// ---- What the game's statistics gained each week

type Row = { character_id: string; stat_id: number; value: string | null; previous_value: string | null; is_baseline: boolean; changed_at: string };
// "character|stat" -> the highest value so far, and what each week added
type Gains = { top: Record<string, number>; weeks: Record<string, Record<string, number>> };

async function statRows(from: string | null, to: string | null): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; ; i += 1000) {
    const page = () => {
      let q = supabase.from("character_statistic_history").select("character_id, stat_id, value, previous_value, is_baseline, changed_at").in("stat_id", STATS);
      if (from) q = q.gte("changed_at", from);
      if (to) q = q.lt("changed_at", to);
      return q.order("changed_at").order("id").range(i, i + 999);
    };
    let { data, error } = await page();
    // The database can be too busy for a moment (it cut this off once on
    // 2026-12-24 while several big pages were being built)
    for (let n = 1; error && n < 3; n++) {
      console.error(`Statistics didn't load (try ${n}): ${error.message}`);
      await new Promise((r) => setTimeout(r, 700 * n));
      ({ data, error } = await page());
    }
    if (error || !data) throw new Error(error?.message ?? "no statistics"); // not cached
    out.push(...(data as Row[]));
    if (data.length < 1000) return out;
  }
}

// Only rises above the highest value seen count: a statistic now and then
// reads "--" for one sync and then comes back, which isn't a gain
function addGains(rows: Row[], was: Gains): Gains {
  const top = { ...was.top };
  const weeks: Gains["weeks"] = { ...was.weeks };
  const key = (r: Row) => `${r.character_id}|${r.stat_id}`;
  for (const r of rows) if (r.is_baseline) top[key(r)] = Math.max(top[key(r)] ?? 0, parseStatNumber(r.value) ?? 0);
  for (const r of rows) {
    if (r.is_baseline) continue;
    const k = key(r);
    const before = Math.max(top[k] ?? 0, parseStatNumber(r.previous_value) ?? 0);
    const now = parseStatNumber(r.value) ?? 0;
    top[k] = Math.max(before, now);
    if (now <= before) continue;
    const w = weekOf(Date.parse(r.changed_at) / 1000);
    weeks[w] = { ...weeks[w], [k]: (weeks[w]?.[k] ?? 0) + now - before };
  }
  return { top, weeks };
}

// Weeks already over barely change (a late sync at most), so they're kept
const pastGains = stableCache(
  "competition-gains-2",
  async (week: string) => addGains(await statRows(null, new Date(weekStart(week) * 1000).toISOString()), { top: {}, weeks: {} }),
  6 * 3600
);

async function gains(thisWeek: string): Promise<Gains["weeks"]> {
  const [past, rows] = await Promise.all([pastGains(thisWeek), statRows(new Date(weekStart(thisWeek) * 1000).toISOString(), null)]);
  return addGains(rows, past).weeks;
}

// ---- Scoring

export type Char = { id: string; name: string; cls: string; level: number; user: string };
type Raw = Omit<Entry, "place" | "points">;

function rank(entries: Raw[]): Entry[] {
  return entries
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value)
    .map((e, _, all) => ({
      ...e,
      place: 1 + all.filter((x) => x.value > e.value).length,
      points: 1 + all.filter((x) => x.value < e.value).length,
    }));
}

export type WeekData = { chars: Char[]; players: Player[]; runs: ReviewRun[]; gains: Gains["weeks"]; found: Map<string, { name: string; at: number }[]>; crafts: { crafter: string; at: number }[] };

// Whether a moment falls in a week
export const during = (w: { start: number; end: number }, t: number) => t >= w.start && t < w.end;

// Each boss a character killed before `end` as a damage dealer, with their
// DPS on it, by the boss's name
export function bossKills(runs: ReviewRun[], c: Char, end: number) {
  const out = new Map<string, { t: number; dps: number; run: ReviewRun }[]>();
  for (const r of runs) {
    const t = Date.parse(r.started_at) / 1000;
    if (t >= end || !r.data.group.some((p) => low(p.name) === low(c.name))) continue;
    if (roleIn(r, c.name, c.cls) !== "dps") continue;
    for (const b of r.data.bosses ?? []) {
      if (!b.kill || b.duration < MIN_KILL_S || !isBossPull(r.instance, b.name)) continue;
      const me = b.players.find((p) => low(p.name) === low(c.name));
      if (!me?.damage) continue;
      const k = bossName(b.name);
      out.set(k, [...(out.get(k) ?? []), { t, dps: me.damage / b.duration, run: r }]);
    }
  }
  return out;
}

export function weekResult(d: WeekData, week: string, now: number): WeekResult {
  const start = weekStart(week);
  const end = weekStart(addWeeks(week, 1));
  const at = (r: ReviewRun) => Date.parse(r.started_at) / 1000;
  const inWeek = (t: number) => during({ start, end }, t);
  const byName = new Map(d.chars.map((c) => [low(c.name), c]));
  const here = (r: ReviewRun) => r.data.group.flatMap((p) => byName.get(low(p.name)) ?? []);
  const link = (r: ReviewRun, c?: Char) => `/runs?run=${r.id}${c ? `&player=${encodeURIComponent(c.name)}` : ""}`;
  const best = (by: Map<string, Raw>, e: Raw) => {
    const was = by.get(e.player);
    if (!was || e.value > was.value) by.set(e.player, e);
  };

  // Fastest clear against how long that place usually takes us
  const racers = new Map<string, Raw>();
  const clean = new Map<string, { won: number; all: number }>();
  for (const [place, clears] of clearsByPlace(d.runs)) {
    for (const r of clears) {
      if (!inWeek(at(r))) continue;
      const died = new Set((r.data.deaths ?? []).map((x) => low(x.name)));
      const seen = new Set<string>();
      for (const c of here(r)) {
        if (seen.has(c.user)) continue;
        seen.add(c.user);
        const n = clean.get(c.user) ?? { won: 0, all: 0 };
        clean.set(c.user, { won: n.won + (died.has(low(c.name)) ? 0 : 1), all: n.all + 1 });
      }
      const before = clears.filter((x) => at(x) < at(r)).map((x) => x.duration_s);
      if (before.length < MIN_BEFORE) continue;
      const usual = median(before);
      const pct = Math.round((100 * (usual - r.duration_s)) / usual);
      for (const c of here(r))
        best(racers, { player: c.user, value: pct, text: `${pct}% faster`, detail: `${place} in ${formatDuration(r.duration_s)}, usually ${formatDuration(usual)}`, href: link(r, c) });
    }
  }

  // Damage on each boss killed against the same character's usual on it
  const improved = new Map<string, Raw>();
  for (const c of d.chars) {
    if (c.level < MAX_LEVEL) continue;
    const changes: number[] = [];
    for (const list of bossKills(d.runs, c, end).values()) {
      const before = list.filter((k) => k.t < start).map((k) => k.dps);
      if (before.length < MIN_BEFORE) continue;
      for (const k of list) if (k.t >= start) changes.push(k.dps / median(before) - 1);
    }
    if (changes.length < MIN_KILLS) continue;
    const pct = Math.round(100 * median(changes));
    best(improved, { player: c.user, value: pct, text: `+${pct}% DPS`, detail: `${c.name}, over ${changes.length} boss kills`, href: `/runs?who=${c.id}` });
  }

  // Interrupts, dispels and resurrections on runs
  const helped = new Map<string, { kicks: number; dispels: number; rezzes: number }>();
  for (const r of d.runs) {
    if (!inWeek(at(r))) continue;
    for (const p of r.data.group) {
      const c = byName.get(low(p.name));
      if (!c) continue;
      const h = helped.get(c.user) ?? { kicks: 0, dispels: 0, rezzes: 0 };
      h.kicks += p.interrupts || 0;
      h.dispels += p.dispels || 0;
      h.rezzes += (r.data.rezzes ?? []).filter((z) => low(z.by) === low(p.name)).length;
      helped.set(c.user, h);
    }
  }

  const g = d.gains[week] ?? {};
  // A player's gains in some statistics, biggest first, by what they're called
  const gained = (user: string, names: Record<number, string>) => {
    const by = new Map<string, number>();
    for (const c of d.chars) if (c.user === user) for (const [s, n] of Object.entries(names)) if (g[`${c.id}|${s}`]) by.set(n, (by.get(n) ?? 0) + g[`${c.id}|${s}`]);
    return [...by].sort((a, b) => b[1] - a[1]);
  };
  const total = (l: [string, number][]) => l.reduce((n, [, v]) => n + v, 0);

  const each = (f: (p: Player) => Omit<Raw, "player"> | null) => rank(d.players.flatMap((p) => {
    const e = f(p);
    return e ? [{ ...e, player: p.id }] : [];
  }));

  const competitions: Competition[] = [
    {
      key: "race", name: "Dungeon Racers",
      rule: "Your quickest full clear, measured against how long that place usually takes our groups. It needs two earlier clears to compare with.",
      entries: rank([...racers.values()]),
    },
    {
      key: "improved", name: "Most Improved",
      rule: "DPS on bosses this week against your own usual on the same bosses, at level 60. The middle result counts, so one lucky fight doesn't win it.",
      entries: rank([...improved.values()]),
    },
    {
      key: "deathless", name: "Deathless",
      rule: "Full dungeon and raid clears where you never died.",
      entries: each((p) => {
        const n = clean.get(p.id);
        return n ? { value: n.won, text: plural(n.won, "clear"), detail: `of ${plural(n.all, "clear")} this week`, href: null } : null;
      }),
    },
    {
      key: "guardian", name: "Guardian Angel",
      rule: "Interrupts, dispels and resurrections on dungeon and raid runs.",
      entries: each((p) => {
        const h = helped.get(p.id);
        if (!h) return null;
        const n = h.kicks + h.dispels + h.rezzes;
        const detail = [h.kicks && plural(h.kicks, "interrupt"), h.dispels && plural(h.dispels, "dispel"), h.rezzes && plural(h.rezzes, "resurrection")].filter(Boolean).join(", ");
        return { value: n, text: plural(n, "save"), detail, href: null };
      }),
    },
    {
      key: "treasure", name: "Treasure Hunter",
      rule: "Boss drops you'd never had before, from the Collection Log.",
      entries: each((p) => {
        const l = (d.found.get(p.id) ?? []).filter((x) => inWeek(x.at));
        return { value: l.length, text: plural(l.length, "new drop"), detail: l.slice(0, 3).map((x) => x.name).join(", ") + (l.length > 3 ? ` and ${l.length - 3} more` : ""), href: "/collections" };
      }),
    },
    {
      key: "gold", name: "Gold Rush",
      rule: "Gold looted and earned from vendors, quests and auctions, as a share of what everyone made. Amounts stay private. Gold sent between characters doesn't count, and spending doesn't take any away.",
      entries: each((p) => {
        // Only shares leave this file, never the amounts
        const all = d.players.reduce((n, x) => n + total(gained(x.id, GOLD)), 0);
        const l = gained(p.id, GOLD);
        const share = all ? (100 * total(l)) / all : 0;
        return { value: share, text: share < 1 ? "under 1%" : `${Math.round(share)}%`, detail: l[0] ? `Mostly ${l[0][0] === "looted" ? "looted" : `from ${l[0][0]}`}` : null, href: null };
      }),
    },
    {
      key: "skills", name: "Profession Race",
      rule: "Skill points gained in any profession, on any character.",
      entries: each((p) => {
        const l = gained(p.id, SKILLS);
        return { value: total(l), text: plural(total(l), "point"), detail: l.slice(0, 3).map(([n, v]) => `${n} +${v}`).join(", "), href: null };
      }),
    },
    {
      key: "crafts", name: "Master Craftsman",
      rule: "Crafting requests delivered to other players.",
      entries: each((p) => {
        const n = d.crafts.filter((x) => x.crafter === p.id && inWeek(x.at)).length;
        return { value: n, text: plural(n, "request"), detail: null, href: null };
      }),
    },
    {
      key: "fish", name: "Angler",
      rule: "Fish caught.",
      entries: each((p) => {
        const n = total(gained(p.id, { [FISH]: "Fish" }));
        return { value: n, text: plural(n, "fish", "fish"), detail: null, href: null };
      }),
    },
  ];

  const standings: Standing[] = d.players
    .map((p) => {
      const mine = competitions.flatMap((c) => c.entries.filter((e) => e.player === p.id));
      return { player: p.id, points: mine.reduce((n, e) => n + e.points, 0), wins: mine.filter((e) => e.place === 1).length, place: 0 };
    })
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  for (const s of standings) s.place = 1 + standings.filter((x) => x.points > s.points || (x.points === s.points && x.wins > s.wins)).length;
  return { week, start, end, over: now >= end, competitions, standings };
}

type CharRow = {
  id: string; name: string; class: string; level: number; user_id: string | null; character_type: string | null;
  profiles: { display_name: string | null; profile_visibility: string | null; show_activity: boolean | null } | null;
};
export type Competitions = { players: Player[]; weeks: WeekResult[] };

async function load(): Promise<WeekData> {
  const thisWeek = weekOf(Date.now() / 1000);
  const [{ data, error }, runs, log, stats, crafts] = await Promise.all([
    supabase.from("characters").select("id, name, class, level, user_id, character_type, profiles!user_id(display_name, profile_visibility, show_activity)").eq("hidden", false).order("level", { ascending: false }),
    reviewRuns(),
    collectionLog(),
    gains(thisWeek),
    deliveredSince(weekStart(FIRST_WEEK)),
  ]);
  if (error) throw new Error(error.message);
  // Private accounts, and ones that hide their activity, aren't entered
  const rows = ((data ?? []) as unknown as CharRow[]).filter((c) => c.user_id && c.profiles && c.profiles.profile_visibility !== "private" && c.profiles.show_activity !== false);
  const chars: Char[] = rows.map((c) => ({ id: c.id, name: c.name, cls: c.class, level: c.level, user: c.user_id! }));
  const players: Player[] = [...new Set(chars.map((c) => c.user))].map((id) => {
    const mine = rows.filter((c) => c.user_id === id);
    const main = mine.find((c) => c.character_type === "Main") ?? mine[0];
    return { id, name: main.profiles?.display_name || main.name, main: { id: main.id, cls: main.class } };
  });

  // When each player first had each boss drop. One they wear with no date
  // was theirs before any of this was recorded.
  const names = new Map(log.places.flatMap((p) => placeItems(p).map((i) => [i.id, i.name] as const)));
  const found: WeekData["found"] = new Map();
  for (const p of players) {
    const first = new Map<number, number>();
    for (const c of chars) {
      if (c.user !== p.id) continue;
      for (const [id, h] of haveOf(log, c.name)) if (names.has(id)) first.set(id, Math.min(first.get(id) ?? Infinity, h.at ?? 0));
    }
    found.set(p.id, [...first].map(([id, t]) => ({ name: names.get(id)!, at: t })).sort((a, b) => a.at - b.at));
  }

  return { chars, players, runs, gains: stats, found, crafts };
}

// This week first, back to the first
export function weekList(): string[] {
  const out: string[] = [];
  for (let w = weekOf(Date.now() / 1000); w >= FIRST_WEEK; w = addWeeks(w, -1)) out.push(w);
  return out;
}

// Shared by everyone for a few minutes
const KEEP_MS = 5 * 60 * 1000;
let kept: { at: number; data: Promise<WeekData> } | null = null;

export async function competitions(): Promise<Competitions> {
  const d = await competitionData();
  const now = Date.now() / 1000;
  return { players: d.players, weeks: weekList().map((w) => weekResult(d, w, now)) };
}

export function competitionData(): Promise<WeekData> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.data;
  const data = load();
  const entry = { at: Date.now(), data };
  kept = entry;
  data.catch(() => {
    if (kept === entry) kept = null;
  });
  return data;
}
