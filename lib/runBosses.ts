import type { RunBoss, RunRow } from "./runs";
import { bossName, dungeonBossList, isBossPull, sameBoss } from "./foreverDungeons";
import { wingCleared } from "./instanceWings";

// A run's boss pulls grouped by boss (2026-12-03, "keep track of a full
// wipe, how many attempts on boss"). The combat log has one entry per pull,
// kill or not; here each boss gets its attempts in order.
//
// A failed pull where nobody died, under RESET_SECONDS, is the boss
// resetting (pulled and dropped, the encounter blipping on and off as the
// fight starts, or a short evade), not a wipe, so it isn't counted as an
// attempt.

const RESET_SECONDS = 20;

export type Attempt = {
  index: number; // position in run.data.bosses, which parses are keyed by
  n: number; // attempt number on this boss, 1-based
  kill: boolean;
  start: number;
  duration: number;
  deaths: number;
  fullWipe: boolean; // everyone in the fight died
  // Who died first on this pull and to what - usually why a wipe happened
  firstDeath: { name: string; spell: string | null; killer: string | null } | null;
};

export type BossSummary = {
  id: number;
  name: string;
  killed: boolean;
  attempts: Attempt[];
  wipes: number;
  fullWipes: number;
  shown: RunBoss; // the pull to show numbers for: the kill, else the last attempt
  shownIndex: number;
};

export type RunStatus = {
  kind: "full" | "partial" | "wipe" | "kills" | "none";
  label: string;
  killed: number;
  total: number | null;
  missing: string[]; // known bosses never killed
};

function isReset(b: RunBoss) {
  return !b.kill && b.duration < RESET_SECONDS && b.players.every((p) => !p.deaths);
}

// `also` is Forever Logs' encounter list for the place, if it has one (see
// isBossPull); pulls that aren't bosses (Ravasaur Hunters) are left out.
export function summarizeBosses(run: RunRow, also?: string[] | null): BossSummary[] {
  const byBoss = new Map<string, BossSummary>();
  const deaths = [...(run.data.deaths ?? [])].sort((a, b) => a.t - b.t);
  (run.data.bosses ?? []).forEach((b, index) => {
    if (isReset(b) || !isBossPull(run.instance, b.name, also)) return;
    const key = String(b.id || b.name);
    let s = byBoss.get(key);
    if (!s) {
      s = { id: b.id, name: bossName(b.name), killed: false, attempts: [], wipes: 0, fullWipes: 0, shown: b, shownIndex: index };
      byBoss.set(key, s);
    }
    const died = b.players.reduce((n, p) => n + (p.deaths || 0), 0);
    const first = deaths.find((d) => d.t >= b.start - 1 && d.t <= b.start + b.duration + 1);
    const fullWipe = !b.kill && b.players.length > 0 && b.players.every((p) => p.deaths > 0);
    s.attempts.push({
      index,
      n: s.attempts.length + 1,
      kill: b.kill,
      start: b.start,
      duration: b.duration,
      deaths: died,
      fullWipe,
      firstDeath: first ? { name: first.name, spell: first.spell, killer: first.killer } : null,
    });
    if (b.kill) {
      s.killed = true;
      s.shown = b;
      s.shownIndex = index;
    } else {
      s.wipes++;
      if (fullWipe) s.fullWipes++;
      if (!s.killed) {
        s.shown = b;
        s.shownIndex = index;
      }
    }
  });
  return [...byBoss.values()];
}

// How far the run got. The boss list is Wowhead's guide for the place
// (lib/foreverDungeons.ts) first, else `fl`, Forever Logs' encounter list.
export function runStatus(run: RunRow, bosses: BossSummary[], fl: string[] | null): RunStatus {
  const known = dungeonBossList(run.instance) ?? fl;
  const killed = bosses.filter((b) => b.killed);
  const last = (run.data.bosses ?? []).filter((b) => !isReset(b) && isBossPull(run.instance, b.name, fl)).at(-1);
  const endedOnWipe = !!last && !last.kill && !killed.some((k) => sameBoss(k.name, last.name));

  if (known && known.length) {
    const missing = known.filter((n) => !killed.some((k) => sameBoss(n, k.name)));
    const got = known.length - missing.length;
    if (!missing.length) return { kind: "full", label: "Full clear", killed: got, total: known.length, missing };
    // A side of Stratholme is cleared once its final boss is dead: several
    // on its list are rare, summoned or optional
    if (wingCleared(run.instance, run.data.bosses)) {
      return { kind: "full", label: `Cleared · ${got}/${known.length} bosses`, killed: got, total: known.length, missing };
    }
    return {
      kind: endedOnWipe ? "wipe" : "partial",
      label: endedOnWipe ? `Ended on a wipe · ${got}/${known.length} bosses` : `Incomplete · ${got}/${known.length} bosses`,
      killed: got,
      total: known.length,
      missing,
    };
  }
  if (endedOnWipe) return { kind: "wipe", label: "Ended on a wipe", killed: killed.length, total: null, missing: [] };
  if (!killed.length) return { kind: "none", label: "No bosses killed", killed: 0, total: null, missing: [] };
  return {
    kind: "kills",
    label: `${killed.length} ${killed.length === 1 ? "boss" : "bosses"} killed`,
    killed: killed.length,
    total: null,
    missing: [],
  };
}

export const STATUS_STYLE: Record<RunStatus["kind"], string> = {
  full: "border-green-600/70 bg-green-900/30 text-green-300",
  partial: "border-amber-600/70 bg-amber-900/30 text-amber-300",
  wipe: "border-red-600/70 bg-red-900/30 text-red-300",
  kills: "border-neutral-600 bg-neutral-900/60 text-gray-300",
  none: "border-neutral-700 bg-neutral-900/60 text-gray-500",
};

export { isReset };

// Time on bosses against everything else (2026-12-03, "do all of them"):
// pulls that weren't resets, from the first to the end of the run
export function timeSplit(run: RunRow) {
  const pulls = (run.data.bosses ?? []).filter((b) => !isReset(b));
  const bossTime = pulls.reduce((n, b) => n + b.duration, 0);
  const start = new Date(run.started_at).getTime() / 1000;
  const firstPull = pulls.length ? Math.max(0, pulls[0].start - start) : null;
  return { bossTime, otherTime: Math.max(0, run.duration_s - bossTime), firstPull };
}
