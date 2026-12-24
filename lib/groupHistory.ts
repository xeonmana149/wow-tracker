// Server-only. The group's history (2026-12-24): a timeline, a Hall of Fame
// and shared milestones. All of it is worked out from posts, runs and drops
// the site already recorded. Private and hidden players are left out, and
// so is gold.

import "server-only";
import { changeStamp } from "./changeStamp";
import { bossKills, competitionData, competitions, weekList, type Char } from "./competitions";
import { loadBestParses } from "./parseBoard";
import { rareDrops } from "./rareDrops";
import { summarizeBosses } from "./runBosses";
import { clearsByPlace } from "./runRecords";
import type { ReviewRun } from "./runReview";
import { formatDuration, isRaid } from "./runs";
import { stableCache } from "./stableCache";
import { supabase } from "./supabase";
import { weekMvp } from "./weeklyRecap";
import type { FameEntry, GroupHistory, HistoryEvent, HistoryKind, SharedMilestone } from "./groupHistoryTypes";

type Post = { kind: string; label: string; user_id: string | null; character_name: string | null; created_at: string };
const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const at = (r: ReviewRun) => Date.parse(r.started_at) / 1000;
const over = (r: ReviewRun) => Date.parse(r.ended_at) / 1000;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const TIERS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const SAME = 15 * 60; // posts this close about the same thing are one moment

async function posts(): Promise<Post[]> {
  const pick = () => supabase.from("activity_log").select("kind, label, user_id, character_name, created_at");
  const [a, b] = await Promise.all([
    pick().in("kind", ["boss_first_kill", "character_created", "profession_maxed", "reputation_milestone", "legacy_completed"]).order("created_at").limit(1000),
    pick().eq("kind", "level_up").like("label", "%reached level 60%").order("created_at").limit(200),
  ]);
  if (a.error || b.error) throw new Error((a.error ?? b.error)!.message);
  return [...(a.data as Post[]), ...(b.data as Post[])].sort((x, y) => x.created_at.localeCompare(y.created_at));
}

// Finished weeks someone was MVP of, newest first
export async function pastMvps(): Promise<GroupHistory["mvps"]> {
  const recaps = await Promise.all(weekList().slice(1).map(weekMvp));
  return recaps.filter((r) => r.mvp.who.length).map((r) => ({ week: r.week, who: r.mvp.who, points: r.mvp.points }));
}

// Whoever was MVP of the week just gone: they have the badge this week
export const lastMvp = async (): Promise<string[]> => (await weekMvp(weekList()[1])).mvp.who;

// `whole` is false when some of it couldn't be read
async function build(): Promise<{ history: GroupHistory; whole: boolean }> {
  let whole = true;
  const quiet = <T,>(what: string, p: Promise<T>, none: T) =>
    p.catch((e) => {
      console.error(`history ${what}:`, e);
      whole = false;
      return none;
    });
  const [d, log, drops, parses, comp, mvps] = await Promise.all([
    competitionData(),
    posts(),
    quiet("drops", rareDrops(), []),
    quiet("parses", loadBestParses().then((x) => {
      if (!x.whole) whole = false;
      return x.best;
    }), []),
    competitions(),
    quiet("mvps", pastMvps(), []),
  ]);
  const names = new Map(d.players.map((p) => [p.id, p.name]));
  const byName = new Map(d.chars.map((c) => [low(c.name), c]));
  const name = (u: string) => names.get(u) ?? "Unknown";
  const here = (r: ReviewRun) => r.data.group.flatMap((p) => byName.get(low(p.name)) ?? []);
  const users = (l: Char[]) => [...new Set(l.map((c) => c.user))];
  const link = (r: ReviewRun, c?: Char) => `/runs?run=${r.id}${c ? `&player=${encodeURIComponent(c.name)}` : ""}`;
  const runs = d.runs.filter((r) => here(r).length).sort((a, b) => at(a) - at(b));

  // ---- Timeline. `did` is what happened, said after the names.
  type Draft = { t: number; kind: HistoryKind; who: string[]; did: string; href: string | null; big: boolean };
  const drafts: Draft[] = [];
  const add = (x: Draft) => {
    // The same thing, posted by each of them
    const same = drafts.find((y) => y.kind === x.kind && y.did === x.did && Math.abs(y.t - x.t) <= SAME);
    if (same) same.who = [...new Set([...same.who, ...x.who])];
    else drafts.push(x);
  };
  const placeKey = (s: string) => low(s).replace(/^the /, "");
  const firstClear = new Map<string, Draft>();
  const firstBosses = new Set<string>();
  const joined = new Set<string>();
  const sixties: { t: number; c: Char; played: string | null }[] = [];
  for (const x of log) {
    const c = x.character_name ? byName.get(low(x.character_name)) : undefined;
    const user = x.character_name ? c?.user : x.user_id && names.has(x.user_id) ? x.user_id : undefined;
    if (!user) continue;
    const t = Date.parse(x.created_at) / 1000;
    const page = c ? `/character/${c.id}` : null;
    if (x.kind === "character_created" && c) {
      const first = !joined.has(user);
      joined.add(user);
      add({ t, kind: "joined", who: [user], did: first ? `joined the tracker with ${c.name}` : `added ${c.name}`, href: page, big: first });
    } else if (x.kind === "level_up" && c) {
      if (!/reached level 60\b/.test(x.label) || sixties.some((s) => s.c.id === c.id)) continue;
      sixties.push({ t, c, played: /\((.+?) played\)/.exec(x.label)?.[1] ?? null });
      add({ t, kind: "level", who: [user], did: `reached level 60 with ${c.name}`, href: page, big: true });
    } else if (x.kind === "boss_first_kill" && c) {
      const m = /cleared (.+) for the first time(?: - (.+?) defeated!)?/.exec(x.label);
      if (!m) continue;
      // These count one boss, and Stratholme and the like have several ends
      const part = !!m[2] && /^(Stratholme|Dire Maul|Scarlet Monastery)$/.test(m[1]);
      const k = placeKey(m[1]);
      const had = firstClear.get(k);
      const what = part ? `beat ${m[2]} in ${m[1]}` : `cleared ${m[1]}`;
      if (had && t - had.t <= SAME) had.who = [...new Set([...had.who, user])];
      else if (!had) {
        const e: Draft = { t, kind: "first", who: [user], did: `${what} for the first time`, href: null, big: true };
        firstClear.set(k, e);
        drafts.push(e);
        if (m[2]) firstBosses.add(low(m[2]));
      } else if (!had.who.includes(user)) add({ t, kind: "first", who: [user], did: `${what} for the first time`, href: null, big: false });
    } else if (x.kind === "profession_maxed" && c) {
      const m = /maxed (.+)$/.exec(x.label);
      if (m) add({ t, kind: "skill", who: [user], did: `maxed ${m[1]} on ${c.name}`, href: page, big: true });
    } else if (x.kind === "reputation_milestone" && c) {
      const m = /reached (Revered|Exalted) with (.+)$/.exec(x.label);
      if (m) add({ t, kind: "skill", who: [user], did: `reached ${m[1]} with ${m[2]} on ${c.name}`, href: page, big: m[1] === "Exalted" });
    } else if (x.kind === "legacy_completed") {
      const m = /Legacy Challenge: (.+)$/.exec(x.label);
      if (m) add({ t, kind: "legacy", who: [user], did: `finished the ${m[1]} Legacy Challenge`, href: "/legacy", big: false });
    }
  }

  // Raid bosses, the first time any of the group beat each
  const raidDone = new Set<string>();
  const killTimes: number[] = [];
  const raidTimes: number[] = [];
  let hardest: { wipes: number; boss: string; run: ReviewRun; t: number } | null = null;
  for (const r of runs) {
    for (const b of summarizeBosses(r)) {
      const i = b.attempts.findIndex((a) => a.kill);
      if (i < 0) continue;
      const t = b.attempts[i].start + b.attempts[i].duration; // starts are full unix times
      const wipes = b.attempts.slice(0, i).filter((a) => a.deaths > 0).length;
      if (wipes && (!hardest || wipes > hardest.wipes)) hardest = { wipes, boss: b.name, run: r, t };
      killTimes.push(t);
      if (!isRaid(r)) continue;
      raidTimes.push(t);
      const k = low(b.name);
      if (raidDone.has(k)) continue;
      raidDone.add(k);
      if (!firstBosses.has(k)) drafts.push({ t, kind: "raid", who: users(here(r)), did: `beat ${b.name} in ${r.instance} for the first time`, href: link(r), big: true });
    }
  }

  const epics = drops.filter((x) => x.epic && byName.has(low(x.who.name)));
  for (const x of epics) {
    const c = byName.get(low(x.who.name))!;
    const legendary = x.item.color.toLowerCase() === "#ff8000";
    add({ t: x.at, kind: "drop", who: [c.user], did: `looted ${x.item.name}${x.place ? ` in ${x.place}` : ""}`, href: x.run ? `/runs?run=${x.run}` : "/collections/drops", big: legendary || (x.chance != null && x.chance <= 5) });
  }

  // ---- Shared milestones, and the day each was reached
  const clears = [...clearsByPlace(runs)].flatMap(([, l]) => l).filter((r) => !isRaid(r));
  const together = runs.filter((r) => users(here(r)).length > 1);
  const count = (key: string, label: string, unit: [string, string], times: number[]) => ({ key, label, unit, steps: times.sort((a, b) => a - b).map((t, i) => [t, i + 1] as const) });
  let secs = 0;
  const tracks = [
    count("kills", "Bosses beaten", ["boss beaten", "bosses beaten"], killTimes),
    count("clears", "Dungeons cleared", ["dungeon clear", "dungeon clears"], clears.map(over)),
    count("raid", "Raid bosses beaten", ["raid boss beaten", "raid bosses beaten"], raidTimes),
    count("together", "Runs together", ["run together", "runs together"], together.map(over)),
    { key: "hours", label: "Hours in runs together", unit: ["hour in runs together", "hours in runs together"] as [string, string], steps: together.map((r) => [over(r), Math.floor((secs += r.duration_s) / 3600)] as const) },
    count("epics", "Epics looted", ["epic looted", "epics looted"], epics.map((x) => x.at)),
  ];
  const milestones: SharedMilestone[] = tracks.map((x) => {
    const n = x.steps[x.steps.length - 1]?.[1] ?? 0;
    for (const tier of TIERS) {
      const hit = x.steps.find(([, v]) => v >= tier);
      if (hit) drafts.push({ t: hit[0], kind: "milestone", who: [], did: `${plural(tier, x.unit[0], x.unit[1])}, as a group`, href: null, big: tier >= 50 });
    }
    return { key: x.key, label: x.label, n, last: [...TIERS].reverse().find((t) => t <= n) ?? 0, next: TIERS.find((t) => t > n) ?? n };
  });

  const events: HistoryEvent[] = drafts
    .sort((a, b) => b.t - a.t)
    .map((x) => {
      const said = x.who.length ? `${list(x.who.map(name))} ${x.did}` : x.did;
      return { t: Math.round(x.t), kind: x.kind, text: said, href: x.href, who: x.who, big: x.big };
    });

  // ---- Hall of Fame
  const fame: FameEntry[] = [];
  const put = (title: string, who: string[], text: string, t: number | null, href: string | null) => who.length && fame.push({ title, who, text, at: t, href });
  const first60 = sixties[0];
  if (first60) put("First to level 60", [first60.c.user], first60.c.name, first60.t, `/character/${first60.c.id}`);
  const hours = (s: string) => Number(/(\d+)d/.exec(s)?.[1] ?? 0) * 24 + Number(/(\d+)h/.exec(s)?.[1] ?? 0);
  const quick = sixties.filter((s) => s.played && hours(s.played)).sort((a, b) => hours(a.played!) - hours(b.played!));
  if (quick.length > 1) put("Quickest to level 60", [quick[0].c.user], `${quick[0].c.name}, in ${quick[0].played} played`, quick[0].t, `/character/${quick[0].c.id}`);
  const pioneers = new Map<string, number>();
  for (const e of firstClear.values()) for (const u of e.who) pioneers.set(u, (pioneers.get(u) ?? 0) + 1);
  const leaders = (m: Map<string, number>) => {
    const most = Math.max(0, ...m.values());
    return { most, who: [...m].filter(([, n]) => n === most && n > 0).map(([u]) => u) };
  };
  const pio = leaders(pioneers);
  put("First into the most places", pio.who, `First of the group to clear ${plural(pio.most, "place")}`, null, null);
  const cleared = new Map<string, number>();
  for (const l of clearsByPlace(runs).values()) for (const r of l) for (const u of users(here(r))) cleared.set(u, (cleared.get(u) ?? 0) + 1);
  const cl = leaders(cleared);
  put("Most clears", cl.who, `${plural(cl.most, "dungeon or raid", "dungeons and raids")} cleared`, null, "/runs");
  let dps: { c: Char; boss: string; dps: number; t: number; run: ReviewRun } | null = null;
  for (const c of d.chars) for (const [boss, l] of bossKills(runs, c, Infinity)) for (const k of l) if (!dps || k.dps > dps.dps) dps = { c, boss, ...k };
  if (dps) put("Highest boss DPS", [dps.c.user], `${Math.round(dps.dps).toLocaleString("en-US")} on ${dps.boss}, by ${dps.c.name}`, dps.t, link(dps.run, dps.c));
  const parse = parses.filter((p) => byName.has(low(p.player))).sort((a, b) => b.percent - a.percent)[0];
  if (parse) {
    const r = runs.find((x) => x.id === parse.runId);
    put("Best parse", [byName.get(low(parse.player))!.user], `${Math.floor(parse.percent)} on ${parse.boss}, by ${parse.player} (Warcraft Logs)`, r ? at(r) : null, `/runs?run=${parse.runId}&player=${encodeURIComponent(parse.player)}`);
  }
  const quickest = [...clearsByPlace(runs)].filter(([, l]) => l.length > 2 && !isRaid(l[0])).map(([place, l]) => ({ place, r: l.reduce((a, b) => (b.duration_s < a.duration_s ? b : a)) })).sort((a, b) => a.r.duration_s - b.r.duration_s)[0];
  if (quickest) put("Quickest dungeon clear", users(here(quickest.r)), `${quickest.place} in ${formatDuration(quickest.r.duration_s)}`, at(quickest.r), link(quickest.r));
  if (hardest) put("Never gave up", users(here(hardest.run)), `Beat ${hardest.boss} after ${plural(hardest.wipes, "wipe")} in one run`, hardest.t, link(hardest.run));
  const lucky = drops.filter((x) => x.chance && byName.has(low(x.who.name))).sort((a, b) => a.chance! - b.chance!)[0];
  if (lucky) put("Rarest drop", [byName.get(low(lucky.who.name))!.user], `${lucky.item.name}, a ${lucky.chance! < 1 ? lucky.chance!.toFixed(1) : Math.round(lucky.chance!)}% drop${lucky.classic ? " in Classic" : ""}`, lucky.at, lucky.run ? `/runs?run=${lucky.run}` : "/collections/drops");
  const won = new Map<string, number>();
  for (const w of comp.weeks) if (w.over) for (const s of w.standings) if (s.place === 1 && s.points) won.set(s.player, (won.get(s.player) ?? 0) + 1);
  const wk = leaders(won);
  put("Most weeks won", wk.who, `${plural(wk.most, "week")} of Weekly Competitions`, null, "/competitions");

  const crowns = new Map<string, number>();
  for (const m of mvps) for (const u of m.who) crowns.set(u, (crowns.get(u) ?? 0) + 1);
  const mv = leaders(crowns);
  put("Most MVP weeks", mv.who, `MVP of ${plural(mv.most, "week")}`, null, "/recap");

  return { whole, history: { players: d.players, events, fame, milestones, mvps, since: runs[0] ? at(runs[0]) : null } };
}

// Kept until something changes (lib/changeStamp) or a new week starts, for
// every server copy, and renewed in the background now and then
const saved = stableCache(
  "group-history-1",
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (stamp: string, week: string) => {
    const got = await build();
    if (!got.whole) throw new Partial(got.history); // not saved
    return got.history;
  },
  30 * 60
);
class Partial extends Error {
  constructor(readonly history: GroupHistory) {
    super("some of the history couldn't be read");
  }
}

const KEEP_MS = 10 * 60 * 1000;
let kept: { at: number; key: string | null; data: Promise<GroupHistory> } | null = null;
export async function groupHistory(): Promise<GroupHistory> {
  const stamp = await changeStamp().catch((e) => (console.error("change stamp:", e), null));
  const week = weekList()[0];
  const key = stamp && `${stamp}|${week}`;
  if (kept && kept.key === key && Date.now() - kept.at < KEEP_MS) return kept.data;
  const data = stamp
    ? saved(stamp, week).catch((e) => {
        if (e instanceof Partial) return e.history;
        throw e;
      })
    : build().then((x) => x.history);
  const entry = { at: Date.now(), key, data };
  kept = entry;
  data.catch(() => {
    if (kept === entry) kept = null;
  });
  return data;
}
