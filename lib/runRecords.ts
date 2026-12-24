import type { RunRow } from "./runs";
import { isReset } from "./runBosses";
import { bossName, isBossPull } from "./foreverDungeons";
import { wholePlace, wingCleared } from "./instanceWings";

// Records and history across everyone's runs (2026-12-03, "do all of
// them"): the fastest kill and best DPS on each boss, the fastest clear of
// each place, who you run with most, and which bosses wipe groups most.

const MIN_KILL_SECONDS = 5;

export type BossRecord = {
  boss: string;
  kills: number;
  fastest: { duration: number; runId: string; characterId: string } | null;
  topDps: { player: string; dps: number; runId: string; characterId: string } | null;
};

// By the whole dungeon: a Stratholme boss is the same boss in a full run
const key = (instance: string, boss: string) => `${wholePlace(instance)}|${boss}`.toLowerCase();

// `counts` limits the top-DPS record to some players (2026-12-03, "we only
// care about our characters and no randoms"): pass the tracked characters.
export function bossRecords(runs: RunRow[], counts?: (player: string) => boolean): Map<string, BossRecord> {
  const out = new Map<string, BossRecord>();
  for (const r of runs) {
    for (const b of r.data.bosses ?? []) {
      if (!b.kill || b.duration < MIN_KILL_SECONDS || !isBossPull(r.instance, b.name)) continue;
      const k = key(r.instance, bossName(b.name));
      const rec = out.get(k) ?? { boss: bossName(b.name), kills: 0, fastest: null, topDps: null };
      rec.kills++;
      if (!rec.fastest || b.duration < rec.fastest.duration) {
        rec.fastest = { duration: b.duration, runId: r.id, characterId: r.character_id };
      }
      for (const p of b.players) {
        if (counts && !counts(p.name)) continue;
        const dps = p.damage / b.duration;
        if (!rec.topDps || dps > rec.topDps.dps) rec.topDps = { player: p.name, dps, runId: r.id, characterId: r.character_id };
      }
      out.set(k, rec);
    }
  }
  return out;
}

export function bossRecordFor(records: Map<string, BossRecord>, instance: string, boss: string) {
  return records.get(key(instance, bossName(boss))) ?? null;
}

// Full clears of each place: the runs that killed the most bosses there
// (so a quick run that skipped half the place doesn't count). A side of
// Stratholme counts by its final boss instead (instanceWings.ts), with at
// least half its bosses: a log that only caught the last fight isn't a clear.
export function clearsByPlace<T extends RunRow>(runs: T[]): Map<string, T[]> {
  const most = new Map<string, number>();
  const mostKinds = new Map<string, number>();
  const kinds = (r: T) => new Set((r.data?.bosses ?? []).filter((b) => b.kill && isBossPull(r.instance, b.name)).map((b) => bossName(b.name))).size;
  for (const r of runs) {
    most.set(r.instance, Math.max(most.get(r.instance) ?? 0, r.bosses_killed));
    mostKinds.set(r.instance, Math.max(mostKinds.get(r.instance) ?? 0, kinds(r)));
  }
  const out = new Map<string, T[]>();
  for (const r of runs) {
    const top = most.get(r.instance) ?? 0;
    // A log that caught only part of a run isn't its time
    const copies = (r as T & { alsoLoggedBy?: RunRow[] }).alsoLoggedBy ?? [];
    if (copies.some((c) => c.bosses_killed > r.bosses_killed)) continue;
    const wing = wingCleared(r.instance, r.data?.bosses);
    if (!(wing === null ? top > 0 && r.bosses_killed >= top : wing && kinds(r) * 2 >= (mostKinds.get(r.instance) ?? 0))) continue;
    out.set(r.instance, [...(out.get(r.instance) ?? []), r]);
  }
  return out;
}

// The fastest clear of each place, and how many there were
export function fastestClears<T extends RunRow>(runs: T[]): Map<string, { run: T; clears: number }> {
  return new Map(
    [...clearsByPlace(runs)].map(([place, l]) => [place, { run: l.reduce((a, b) => (b.duration_s < a.duration_s ? b : a)), clears: l.length }])
  );
}

export type Companion = { name: string; runs: number; kills: number; wipes: number; lastAt: string };

// Everyone who shared a run with `name`, most runs first
export function companions(runs: RunRow[], name: string): Companion[] {
  const me = name.toLowerCase();
  const out = new Map<string, Companion>();
  for (const r of runs) {
    const group = r.data.group ?? [];
    if (!group.some((p) => p.name?.toLowerCase() === me)) continue;
    const pulls = (r.data.bosses ?? []).filter((b) => !isReset(b) && isBossPull(r.instance, b.name));
    const kills = pulls.filter((b) => b.kill).length;
    for (const p of group) {
      if (!p.name || p.name.toLowerCase() === me) continue;
      const c = out.get(p.name.toLowerCase()) ?? { name: p.name, runs: 0, kills: 0, wipes: 0, lastAt: r.started_at };
      c.runs++;
      c.kills += kills;
      c.wipes += pulls.length - kills;
      if (r.started_at > c.lastAt) c.lastAt = r.started_at;
      out.set(p.name.toLowerCase(), c);
    }
  }
  return [...out.values()].sort((a, b) => b.runs - a.runs || b.lastAt.localeCompare(a.lastAt));
}

export type BossDanger = { boss: string; instance: string; pulls: number; kills: number; wipes: number; fullWipes: number; deaths: number };

// Bosses by how often they wipe groups
export function dangerousBosses(runs: RunRow[]): BossDanger[] {
  const out = new Map<string, BossDanger>();
  for (const r of runs) {
    for (const b of r.data.bosses ?? []) {
      if (isReset(b) || !isBossPull(r.instance, b.name)) continue;
      const k = key(r.instance, bossName(b.name));
      const d = out.get(k) ?? { boss: bossName(b.name), instance: wholePlace(r.instance), pulls: 0, kills: 0, wipes: 0, fullWipes: 0, deaths: 0 };
      d.pulls++;
      if (b.kill) d.kills++;
      else {
        d.wipes++;
        if (b.players.length && b.players.every((p) => p.deaths > 0)) d.fullWipes++;
      }
      d.deaths += b.players.reduce((n, p) => n + (p.deaths || 0), 0);
      out.set(k, d);
    }
  }
  return [...out.values()].sort((a, b) => b.wipes - a.wipes || b.deaths - a.deaths || b.pulls - a.pulls);
}
