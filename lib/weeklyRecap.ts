// Server-only. The weekly recap (2026-12-23, from the site review): one
// moment for the group, a highlight for everyone who played, and the luck
// of the week. Built from the same runs, posts and rolls the rest of the
// site shows, so nothing in it is made up or typed in.
//
// Two rules from the review: gold amounts never appear, and nobody is
// called out for a week off or a bad one. Deaths are kept apart, for the
// page to fold away.

import "server-only";
import { bossKills, competitionData, during, weekResult, type Char, type WeekData } from "./competitions";
import type { Player, WeekResult } from "./competitionTypes";
import { dryStreaks, fromWhom, type Streak } from "./dryStreaks";
import { mvpOf, type Mvp } from "./mvp";
import { summarizeBosses } from "./runBosses";
import { clearsByPlace } from "./runRecords";
import { lootOf, type ReviewRun } from "./runReview";
import { isRaid, wholeHours } from "./runs";
import { supabase } from "./supabase";

export type Line = { text: string; href: string | null };
export type PlayerRecap = { player: Player; highlight: Line; more: Line[]; stats: string[] };
export type Recap = {
  week: string;
  start: number;
  end: number;
  over: boolean;
  moment: Line | null;
  stats: { label: string; value: string }[];
  mvp: Mvp;
  who: Player[];
  players: PlayerRecap[];
  luck: { label: string; text: string; href: string | null }[];
  oops: string[];
};

type Post = { kind: string; label: string; user_id: string | null; character_name: string | null; created_at: string };
const KINDS = ["boss_first_kill", "item_looted", "level_up", "achievement_earned", "legacy_completed", "reputation_milestone", "mount_learned", "riding_learned", "profession_maxed", "rare_kill", "pve_death"];

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const nth = (n: number) => ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][n - 1] ?? `${n}th`;

async function posts(start: number, end: number): Promise<Post[]> {
  const { data, error } = await supabase
    .from("activity_log")
    .select("kind, label, user_id, character_name, created_at")
    .in("kind", KINDS)
    .gte("created_at", new Date(start * 1000).toISOString())
    .lt("created_at", new Date(end * 1000).toISOString())
    .order("created_at")
    .limit(1000);
  if (error) throw new Error(error.message);
  return data as Post[];
}

// score: how good a story it is. kind: so two people don't get the same one.
type Story = Line & { score: number; kind: string };

function build(d: WeekData, w: WeekResult, log: Post[], streaks: Streak[]): Recap {
  const names = new Map(d.players.map((p) => [p.id, p.name]));
  const byName = new Map(d.chars.map((c) => [low(c.name), c]));
  const at = (r: ReviewRun) => Date.parse(r.started_at) / 1000;
  const runs = d.runs.filter((r) => during(w, at(r)));
  const here = (r: ReviewRun) => r.data.group.flatMap((p) => byName.get(low(p.name)) ?? []);
  const users = (l: Char[]) => [...new Set(l.map((c) => c.user))];
  const link = (r: ReviewRun, c?: Char) => `/runs?run=${r.id}${c ? `&player=${encodeURIComponent(c.name)}` : ""}`;
  // Posts from accounts and characters that are entered
  const said = log.filter((x) => (x.character_name ? byName.has(low(x.character_name)) : !!x.user_id && names.has(x.user_id)));
  const owner = (x: Post) => (x.character_name ? byName.get(low(x.character_name))!.user : x.user_id!);

  const stories = new Map<string, Story[]>(d.players.map((p) => [p.id, []]));
  const moments: Story[] = [];
  const tell = (user: string, s: Story) => stories.get(user)?.push(s);

  // Bosses that took more than one go
  let bossKillsAll = 0;
  let raidBosses = 0;
  for (const r of runs) {
    const mine = here(r);
    for (const b of summarizeBosses(r)) {
      const kill = b.attempts.findIndex((a) => a.kill);
      if (kill < 0) continue;
      bossKillsAll++;
      if (isRaid(r)) raidBosses++;
      const wipes = b.attempts.slice(0, kill).filter((a) => a.deaths > 0).length;
      if (!wipes) continue;
      const text = `Beat ${b.name} on the ${nth(wipes + 1)} try`;
      const score = 65 + 8 * Math.min(wipes, 4) + (isRaid(r) ? 4 : 0);
      for (const c of mine) tell(c.user, { text, href: link(r, c), score, kind: "comeback" });
      if (users(mine).length > 1) moments.push({ text: `${list(users(mine).map((u) => names.get(u)!))} beat ${b.name} together on the ${nth(wipes + 1)} try`, href: link(r), score: score + 10, kind: "comeback" });
    }
  }

  // First clears. Two people's posts about the same kill are one moment.
  const firsts = new Map<string, { place: string; boss: string; who: Set<string> }>();
  for (const x of said) {
    if (x.kind !== "boss_first_kill") continue;
    const m = /cleared (.+) for the first time(?: - (.+?) defeated!)?/.exec(x.label);
    if (!m) continue;
    const c = byName.get(low(x.character_name))!;
    const t = Date.parse(x.created_at) / 1000;
    // Its run, when there is one: the character was in it and it ended about then
    const r = runs.find((r) => here(r).some((h) => h.id === c.id) && t >= at(r) && t <= Date.parse(r.ended_at) / 1000 + 900 && (r.data.bosses ?? []).some((b) => b.kill && low(b.name) === low(m[2])));
    tell(c.user, { // The game counts these by one boss, and they have more than one end
      text: m[2] && /^(Stratholme|Dire Maul|Scarlet Monastery)$/.test(m[1]) ? `First ${m[2]} kill, in ${m[1]}` : `First clear of ${m[1]}`, href: r ? link(r, c) : null, score: c.level >= 58 ? 78 : 66, kind: `first ${m[1]}` });
    const k = `${m[1]}|${Math.round(t / 900)}`;
    const e = firsts.get(k) ?? { place: m[1], boss: m[2] ?? "", who: new Set<string>() };
    e.who.add(c.user);
    firsts.set(k, e);
  }
  for (const f of firsts.values())
    if (f.who.size > 1) moments.push({ text: `${list([...f.who].map((u) => names.get(u)!))} cleared ${f.place} for the first time, together`, href: null, score: 95, kind: "first" });

  // Fastest clear of a place yet
  const records = new Map<string, Story>();
  for (const [place, clears] of clearsByPlace(d.runs)) {
    const until = clears.filter((r) => at(r) < w.end);
    if (until.length < 3) continue;
    const best = until.reduce((a, b) => (b.duration_s < a.duration_s ? b : a));
    if (!during(w, at(best))) continue;
    const mins = Math.round(best.duration_s / 60);
    for (const c of here(best)) tell(c.user, { text: `Fastest ${place} clear yet: ${mins} minutes`, href: link(best, c), score: 72, kind: `fastest ${place}` });
    if (users(here(best)).length > 1) records.set(place, { text: `${list(users(here(best)).map((u) => names.get(u)!))} set the fastest ${place} clear yet: ${mins} minutes`, href: link(best), score: 74, kind: "fastest" });
  }
  moments.push(...records.values());

  // Epics they looted themselves
  let epics = 0;
  for (const x of said) {
    if (x.kind === "item_looted") {
      const m = /^(.+?) looted (.+) \(Epic\)(?: in (.+?))?(?: \(in a group with .*)?$/.exec(x.label);
      if (!m || low(m[1]) !== low(x.character_name)) continue;
      epics++;
      tell(owner(x), { text: `Looted ${m[2]}${m[3] ? ` in ${m[3]}` : ""}`, href: `/collections`, score: 82, kind: "epic" });
    }
    if (x.kind === "level_up") {
      const level = Number(/reached level (\d+)/.exec(x.label)?.[1]);
      if (level === 60) tell(owner(x), { text: `${x.character_name} reached level 60`, href: null, score: 100, kind: "sixty" });
    }
    if (x.kind === "legacy_completed") {
      const m = /Legacy Challenge: (.+)$/.exec(x.label);
      if (m) tell(owner(x), { text: `Finished the ${m[1]} Legacy Challenge`, href: null, score: 45, kind: "legacy" });
    }
    if (x.kind === "profession_maxed" || x.kind === "rare_kill" || x.kind === "reputation_milestone" || x.kind === "mount_learned" || x.kind === "riding_learned") tell(owner(x), { text: x.label, href: null, score: 48, kind: x.kind });
  }

  // Best damage yet on a boss, against their own earlier kills
  for (const c of d.chars) {
    let count = 0;
    let top: { boss: string; dps: number; was: number; run: ReviewRun } | null = null;
    for (const [boss, kills] of bossKills(d.runs, c, w.end)) {
      const before = kills.filter((k) => k.t < w.start).map((k) => k.dps);
      if (before.length < 2) continue;
      const was = Math.max(...before);
      const best = kills.filter((k) => k.t >= w.start).sort((a, b) => b.dps - a.dps)[0];
      if (!best || best.dps <= was) continue;
      count++;
      if (!top || best.dps / was > top.dps / top.was) top = { boss, dps: best.dps, was, run: best.run };
    }
    if (top) tell(c.user, { text: `Personal best DPS on ${count > 1 ? `${plural(count, "boss", "bosses")}, the biggest on ${top.boss}` : top.boss} (${Math.round(top.dps)}, was ${Math.round(top.was)})`, href: link(top.run, c), score: 62, kind: "best" });
  }

  // Rolls
  const rolled: { user: string; who: string; item: string; roll: number; won: boolean; next: number | null; winner: string | null; q: number; run: ReviewRun; c: Char }[] = [];
  for (const r of runs) {
    const logs = [r, ...r.alsoLoggedBy];
    const group = [...new Map(logs.flatMap((l) => l.data.group).map((p) => [low(p.name), p])).values()];
    for (const x of lootOf(Object.assign({}, ...logs.map((l) => l.data.addon ?? {})), group).rows) {
      const winner = x.roll?.winner;
      if (!x.roll || !winner) continue;
      const won = x.roll.rows.find((y) => low(y.name) === low(winner));
      // Only rolls of the same kind compete: any Need beats every Greed
      const rivals = x.roll.rows.filter((y) => y.roll != null && y.pick === won?.pick);
      if (!won || won.roll == null || rivals.length < 2) continue;
      for (const y of rivals) {
        const c = byName.get(low(y.name));
        if (!c) continue;
        const others = rivals.filter((z) => z !== y).map((z) => z.roll!);
        rolled.push({ user: c.user, who: names.get(c.user)!, item: x.item, roll: y.roll!, won: y === won, next: y === won ? Math.max(...others) : won.roll, winner, q: x.q, run: r, c });
      }
    }
  }
  const good = rolled.filter((x) => x.q >= 3);
  const lucky = good.filter((x) => x.won).sort((a, b) => b.roll - a.roll)[0];
  const narrow = good.filter((x) => x.won && x !== lucky).sort((a, b) => a.roll - a.next! - (b.roll - b.next!) || b.roll - a.roll)[0];
  const robbed = good.filter((x) => !x.won).sort((a, b) => b.roll - a.roll)[0];
  const luck: Recap["luck"] = [];
  if (lucky) luck.push({ label: "Luckiest roll", text: `${lucky.who} rolled ${lucky.roll} for ${lucky.item}`, href: link(lucky.run, lucky.c) });
  if (narrow && narrow.roll - narrow.next! <= 5) luck.push({ label: "Closest win", text: narrow.roll === narrow.next ? `${narrow.who} won a tie at ${narrow.roll} for ${narrow.item}` : `${narrow.who} took ${narrow.item} with ${narrow.roll} against ${narrow.next}`, href: link(narrow.run, narrow.c) });
  if (robbed && robbed.roll >= 80) luck.push({ label: "So close", text: robbed.roll === robbed.next ? `${robbed.who} rolled ${robbed.roll} for ${robbed.item} and lost the tie` : `${robbed.who} rolled ${robbed.roll} for ${robbed.item} and still lost to ${robbed.next}`, href: link(robbed.run, robbed.c) });
  // Still waiting on a drop they need, when it's worse than a coin toss and
  // they tried again this week
  const dry = streaks.find((s) => s.kills >= 3 && s.odds != null && s.odds <= 0.5 && during(w, s.newest.at) && s.person.userId && names.has(s.person.userId) && byName.has(low(s.person.name)));
  if (dry) luck.push({ label: "Unluckiest streak", text: `${names.get(dry.person.userId!)}: ${dry.kills} kills of ${fromWhom(dry)} without ${dry.item.name} dropping`, href: `/collections?who=${dry.person.id}` });
  for (const p of d.players) {
    const best = good.filter((x) => x.won && x.user === p.id).sort((a, b) => b.roll - a.roll)[0];
    if (best && best.roll >= 80) tell(p.id, { text: `Won ${best.item} with a ${best.roll}`, href: link(best.run, best.c), score: 50, kind: "roll" });
  }

  // Competitions won outright
  for (const c of w.competitions) {
    const first = c.entries.filter((e) => e.place === 1);
    if (first.length === 1 && c.entries.length > 1) tell(first[0].player, { text: `${w.over ? "Won" : "Leading"} ${c.name}: ${first[0].text}`, href: `/competitions?week=${w.week}`, score: 58, kind: `won ${c.key}` });
  }

  // Everyone who did something gets a card. The best story leads it, and a
  // story someone else already leads with is passed over when there's another.
  const levels = (u: string) => said.filter((x) => x.kind === "level_up" && owner(x) === u).length;
  const deeds = (u: string) => said.filter((x) => (x.kind === "achievement_earned" || x.kind === "legacy_completed") && owner(x) === u).length;
  const used = new Set<string>();
  const players = d.players.flatMap((p): PlayerRecap[] => {
    const seen = new Set<string>();
    const all = stories.get(p.id)!.sort((a, b) => b.score - a.score).filter((s) => !seen.has(s.text) && seen.add(s.text));
    const count = runs.filter((r) => here(r).some((c) => c.user === p.id)).length;
    const drops = (d.found.get(p.id) ?? []).filter((x) => during(w, x.at)).length;
    const stats = [count && plural(count, "run"), drops && plural(drops, "new drop"), levels(p.id) && plural(levels(p.id), "level"), deeds(p.id) && plural(deeds(p.id), "achievement")].filter((x): x is string => !!x);
    const lead = all.find((s) => !used.has(s.text)) ?? all[0];
    if (!lead) return stats.length ? [{ player: p, highlight: { text: `Put in ${stats[0]}`, href: null }, more: [], stats }] : [];
    used.add(lead.text);
    // A few more, one of each kind
    const kinds = new Set([lead.kind]);
    const more = all.filter((s) => s !== lead && !kinds.has(s.kind) && kinds.add(s.kind)).slice(0, 4);
    return [{ player: p, highlight: { text: lead.text, href: lead.href }, more: more.map(({ text, href }) => ({ text, href })), stats }];
  });

  const together = runs.filter((r) => users(here(r)).length > 1);
  const clears = [...clearsByPlace(d.runs).values()].flat().filter((r) => during(w, at(r)) && !isRaid(r)).length;
  const moment = moments.sort((a, b) => b.score - a.score)[0] ?? (together.length ? { text: `${plural(together.length, "run")} together this week`, href: null } : null);
  const stats = [
    { label: "Time in runs together", value: together.length ? wholeHours(together.reduce((n, r) => n + r.duration_s, 0)) : null },
    { label: "Dungeons cleared", value: clears },
    { label: "Bosses beaten", value: bossKillsAll },
    { label: "Raid bosses", value: raidBosses },
    { label: "Epics looted", value: epics },
    { label: "Achievements", value: said.filter((x) => x.kind === "achievement_earned" || x.kind === "legacy_completed").length },
  ].flatMap((s) => (s.value ? [{ label: s.label, value: String(s.value) }] : []));

  // Falls first, then losing to something far below them
  const falls = said.filter((x) => x.kind === "pve_death" && !/ was killed by .+\(lvl | died in /.test(x.label)).map((x) => x.label);
  const weak = said
    .flatMap((x) => {
      const m = x.kind === "pve_death" ? /\(lvl (\d+)\) was killed by .+? \(lvl (\d+)/.exec(x.label) : null;
      return m && +m[1] - +m[2] >= 3 ? [{ text: x.label, gap: +m[1] - +m[2] }] : [];
    })
    .sort((a, b) => b.gap - a.gap)
    .map((x) => x.text);
  const oops = [...weak.slice(0, 2), ...falls.slice(0, 3)].slice(0, 4);

  const mvp = mvpOf(d, w, (u) => ({ levels: levels(u), deeds: deeds(u) }));

  return { mvp, who: d.players, week: w.week, start: w.start, end: w.end, over: w.over, moment: moment && { text: moment.text, href: moment.href }, stats, players, luck, oops };
}

// Only a week's MVP, without the drop streaks, which take most of a recap's time
export async function weekMvp(week: string): Promise<Pick<Recap, "week" | "mvp">> {
  const d = await competitionData();
  const w = weekResult(d, week, Date.now() / 1000);
  return { week, mvp: build(d, w, await posts(w.start, w.end), []).mvp };
}

const KEEP_MS = 5 * 60 * 1000;
const kept = new Map<string, { at: number; data: Promise<Recap> }>();

export function weeklyRecap(week: string): Promise<Recap> {
  const hit = kept.get(week);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.data;
  const data = (async () => {
    const d = await competitionData();
    const w = weekResult(d, week, Date.now() / 1000);
    const [log, streaks] = await Promise.all([
      posts(w.start, w.end),
      dryStreaks(w.end).catch((e) => {
        console.error("recap dry streaks:", e);
        return [];
      }),
    ]);
    return build(d, w, log, streaks);
  })();
  const entry = { at: Date.now(), data };
  kept.set(week, entry);
  data.catch(() => {
    if (kept.get(week) === entry) kept.delete(week);
  });
  return data;
}
