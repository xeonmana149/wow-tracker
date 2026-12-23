// How much each statistic went up over a period (2026-12-24, from the site
// review). Pure: lib/statPeriods.ts loads the data, and the page only needs
// the types and names.

import { statHow } from "./accountStatistics";
import { parseStatNumber } from "./achievements";
import { PERIODS, type PeriodKey, type StatGain, type StatPeriod } from "./statPeriodTypes";

export type HistoryRow = { character_id: string; stat_id: number; category: string | null; name: string | null; value: string | null; previous_value: string | null; is_baseline: boolean; changed_at: string };

// One statistic of one character: every rise as [when, by how much], and
// the highest value reached
export type Track = { character: string; id: number; name: string; category: string; best: boolean; money: boolean; top: number; ups: [number, number][] };
// Each character's changes in time order, and when recording began
export type History = { tracks: Track[]; seen: Record<string, number[]>; since: Record<string, number> };

// Playing again after a longer break than this is a new session
const BREAK = 90 * 60;
const DAY = 86400;

// Rows must be in time order. Only rises above the highest value so far
// count: a statistic now and then reads "--" for one sync and comes back.
export function historyOf(rows: HistoryRow[]): History {
  const tracks = new Map<string, Track>();
  const seen: History["seen"] = {};
  const since: History["since"] = {};
  const starts = new Map<string, number>();
  for (const r of rows) if (r.is_baseline) starts.set(`${r.character_id}|${r.stat_id}`, parseStatNumber(r.value) ?? 0);
  for (const r of rows) {
    const t = Math.round(Date.parse(r.changed_at) / 1000);
    // A starting value can carry an older date than the recording itself, so
    // recording is only known to be running from the first change
    if (r.is_baseline) continue;
    since[r.character_id] = Math.min(since[r.character_id] ?? t, t);
    (seen[r.character_id] ??= []).push(t);
    const name = r.name ?? "";
    const how = statHow(name);
    if (how === "average") continue;
    const now = parseStatNumber(r.value);
    if (now === null) continue; // "4299 (Humanoid)", "--"
    const key = `${r.character_id}|${r.stat_id}`;
    const old = tracks.get(key);
    const before = Math.max(old?.top ?? starts.get(key) ?? 0, parseStatNumber(r.previous_value) ?? 0);
    const track = old ?? { character: r.character_id, id: r.stat_id, name, category: r.category ?? "", best: how === "best", money: false, top: before, ups: [] };
    if (!old) tracks.set(key, track);
    if (r.value?.includes("MoneyFrame")) track.money = true;
    if (now > before) track.ups.push([t, now - before]);
    track.top = Math.max(before, now);
  }
  return { tracks: [...tracks.values()], seen, since };
}

function lastSession(times: number[]): { from: number; until: number } | null {
  if (!times.length) return null;
  const s = [...times].sort((a, b) => a - b);
  let i = s.length - 1;
  while (i > 0 && s[i] - s[i - 1] <= BREAK) i--;
  return { from: s[i], until: s[s.length - 1] };
}

const between = (ups: [number, number][], from: number, to: number) => ups.reduce((n, [t, g]) => (t >= from && t < to ? n + g : n), 0);

export function periodOf(h: History, ids: string[], key: PeriodKey, now: number, names: Record<string, string>): Omit<StatPeriod, "hidden" | "owner"> {
  const began = ids.map((i) => h.since[i]).filter((t) => t !== undefined);
  const since = began.length ? Math.min(...began) : null;
  const days = PERIODS.find((p) => p.key === key)!.days;
  let from = now - days * DAY;
  let until = now;
  let use = ids;
  let who: string | null = null;
  if (key === "session") {
    // The latest one of any of these characters, and only that character's
    const all = ids.flatMap((id) => { const s = lastSession(h.seen[id] ?? []); return s ? [{ id, ...s }] : []; });
    const last = all.sort((a, b) => b.until - a.until)[0];
    if (!last) return { since, from: null, until: null, who: null, compared: false, rows: [] };
    ({ from, until } = last);
    use = [last.id];
    who = names[last.id] ?? null;
  }
  const mine = new Set(use);
  // Fair only if every character counted was being recorded all through both
  const compared = days > 0 && since !== null && since <= from - days * DAY;
  const rows = new Map<number, StatGain>();
  for (const t of h.tracks) {
    if (!mine.has(t.character)) continue;
    const gain = between(t.ups, from, until + 1);
    const before = compared ? between(t.ups, from - days * DAY, from) : null;
    if (!gain && !before) continue;
    const old = rows.get(t.id);
    const row: StatGain = { id: t.id, name: t.name, category: t.category, money: t.money, gain, before, best: t.best, to: t.top, who: use.length > 1 ? (names[t.character] ?? null) : null };
    if (!old) rows.set(t.id, row);
    // Skills and records aren't added together: the biggest rise shows
    else if (t.best) { if (gain > old.gain) rows.set(t.id, row); }
    else { old.gain += gain; old.money ||= t.money; if (before !== null) old.before = (old.before ?? 0) + before; }
  }
  // The game counts a few things twice under one name: show each name once
  const named = new Map<string, StatGain>();
  for (const r of rows.values()) {
    const k = `${r.category}|${r.name}`;
    if ((r.gain > 0 || !r.best) && r.gain >= (named.get(k)?.gain ?? 0)) named.set(k, r);
  }
  return { since, from, until, who, compared, rows: [...named.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)) };
}
