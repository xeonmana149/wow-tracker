// Server-only. Award votes, one small file per account in the market bucket
// (awards/<user id>.json), so two people voting at once can't overwrite
// each other.

import "server-only";
import { AWARD_KEYS, tally, type AwardKey, type AwardResult, type AwardView, type Moment, type Picks } from "./awards";
import { competitionData, FIRST_WEEK, weekList } from "./competitions";
import { getJsonOrThrow, putJson } from "./marketStore";
import { supabase } from "./supabase";
import { addWeeks, isWeek, weekOf, weekStart } from "./weeks";

type File = { v: 1; weeks: Record<string, Picks> };
const file = (user: string) => `awards/${user}.json`;
const MAX_MOMENTS = 10;
const KEEP_MS = 30_000;

async function read(user: string): Promise<File> {
  const f = (await getJsonOrThrow(file(user))) as File | null;
  if (f === null) return { v: 1, weeks: {} };
  if (f.v !== 1 || !f.weeks || typeof f.weeks !== "object") throw new Error("awards file is damaged");
  const weeks: File["weeks"] = {};
  for (const [w, p] of Object.entries(f.weeks)) if (isWeek(w) && p && typeof p === "object") weeks[w] = Object.fromEntries(AWARD_KEYS.flatMap((k) => (typeof p[k] === "string" ? [[k, p[k]]] : [])));
  return { v: 1, weeks };
}
const kept = new Map<string, { at: number; f: Promise<File> }>();
function recent(user: string): Promise<File> {
  const had = kept.get(user);
  if (had && Date.now() - had.at < KEEP_MS) return had.f;
  const f = read(user);
  kept.set(user, { at: Date.now(), f });
  f.catch(() => kept.delete(user));
  return f;
}

// The week being voted on: the last one that finished
export const voteWeek = () => addWeeks(weekOf(Date.now() / 1000), -1);

// Falls, and losing to something well below them, come first
const momentsKept = new Map<string, Promise<Moment[]>>();
function moments(week: string): Promise<Moment[]> {
  const had = momentsKept.get(week);
  if (had) return had;
  const p = (async () => {
    const [d, { data, error }] = await Promise.all([
      competitionData(),
      supabase.from("activity_log").select("id, label, character_name").eq("kind", "pve_death").gte("created_at", new Date(weekStart(week) * 1000).toISOString()).lt("created_at", new Date(weekStart(addWeeks(week, 1)) * 1000).toISOString()).order("created_at").limit(500),
    ]);
    if (error) throw new Error(error.message);
    const owner = new Map(d.chars.map((c) => [c.name.toLowerCase(), c.user]));
    const seen = new Set<string>();
    return (data ?? [])
      .flatMap((x) => {
        const user = owner.get(String(x.character_name ?? "").toLowerCase());
        const label = String(x.label);
        if (!user || seen.has(label)) return [];
        seen.add(label);
        const m = /\(lvl (\d+)\) was killed by .+? \(lvl (\d+)/.exec(label);
        const gap = m ? Number(m[1]) - Number(m[2]) : 0;
        const score = gap >= 3 ? 50 + gap : / was killed by .+\(lvl | died in /.test(label) ? 0 : 40;
        return [{ id: String(x.id), user, text: label, score }];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_MOMENTS)
      .map(({ id, user, text }) => ({ id, user, text }));
  })();
  momentsKept.set(week, p);
  // A late sync can still add one
  setTimeout(() => momentsKept.delete(week), 10 * 60_000).unref?.();
  p.catch(() => momentsKept.delete(week));
  return p;
}

export async function awardView(me: string): Promise<AwardView> {
  const week = voteWeek();
  const { players } = await competitionData();
  const canVote = players.length > 1 && players.some((p) => p.id === me);
  if (!canVote) return { me, canVote, week, players: [], moments: [], votes: [] };
  const [files, list] = await Promise.all([Promise.all(players.map((p) => recent(p.id))), moments(week)]);
  return {
    me, canVote, week,
    players: players.map(({ id, name }) => ({ id, name })),
    moments: list,
    votes: players.flatMap((p, i) => (files[i].weeks[week] && Object.keys(files[i].weeks[week]).length ? [{ by: p.id, name: p.name, picks: files[i].weeks[week] }] : [])),
  };
}

// Sets or takes back one of someone's picks. What's wrong, or null.
export async function voteAward(me: string, week: string, key: AwardKey, pick: string | null): Promise<string | null> {
  if (week !== voteWeek()) return "Voting for that week has closed. Refresh to see the new one.";
  const { players } = await competitionData();
  if (!players.some((p) => p.id === me)) return "You need a character on the site to vote.";
  if (pick) {
    const user = key === "funny" ? (await moments(week)).find((m) => m.id === pick)?.user : players.find((p) => p.id === pick)?.id;
    if (!user) return "That isn't there to vote for any more.";
    if (user === me) return "You can't vote for yourself.";
  }
  const f = await read(me);
  const picks = { ...f.weeks[week] };
  if (pick) picks[key] = pick;
  else delete picks[key];
  const next: File = { v: 1, weeks: { ...f.weeks, [week]: picks } };
  await putJson(file(me), next);
  kept.set(me, { at: Date.now(), f: Promise.resolve(next) });
  return null;
}

// Whether someone still has last week's vote to give
export async function voteDue(me: string): Promise<string | null> {
  const week = voteWeek();
  if (week < FIRST_WEEK) return null;
  return Object.keys((await recent(me)).weeks[week] ?? {}).length ? null : week;
}

// Winners of weeks whose voting has closed, newest first
export async function pastAwards(): Promise<AwardResult[]> {
  const { players } = await competitionData();
  const files = await Promise.all(players.map((p) => recent(p.id)));
  const known = new Set(players.map((p) => p.id));
  const out: AwardResult[] = [];
  for (const week of weekList().filter((w) => w < voteWeek())) {
    const picks = files.flatMap((f) => (f.weeks[week] ? [f.weeks[week]] : []));
    for (const key of AWARD_KEYS) {
      const t = tally(picks, key);
      if (!t) continue;
      if (key !== "funny") {
        const who = t.ids.filter((id) => known.has(id));
        if (who.length) out.push({ week, key, who, text: null, votes: t.votes });
        continue;
      }
      const { data, error } = await supabase.from("activity_log").select("id, label, user_id").in("id", t.ids);
      if (error) throw new Error(error.message);
      for (const x of data ?? []) if (x.user_id && known.has(x.user_id)) out.push({ week, key, who: [x.user_id], text: String(x.label), votes: t.votes });
    }
  }
  return out;
}
