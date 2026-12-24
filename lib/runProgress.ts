// One player's progress over their runs at a place (2026-12-24, "start on
// the performance coaching"): what to aim for next time, whether they did
// what the last run asked, this kill beside their best one, and what lying
// dead cost. Worked out again from the stored runs each time, so nothing is
// saved: last time's goals are the ones that run gives today.
//
// The combat log the tray keeps has hits, not casts, and no buffs or other
// players' gear, so there are no uptimes here and nobody is measured
// against "similar" players: only against themselves.

import type { Goal, Mark, Metric, Progress, Spell } from "../app/runs/review/model";
import { bossName } from "./foreverDungeons";
import { summarizeBosses } from "./runBosses";
import type { Role } from "./runRole";
import type { RunBoss, RunRow, RunSpell } from "./runs";

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const MIN_KILL_S = 10; // shorter kills say little about damage a second
const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

type Kill = { key: string; name: string; rate: number; seconds: number; spells: RunSpell[] | null; mark: Mark };
type Input = {
  run: RunRow;
  before: RunRow | null; // their last run here in the same role
  earlier: RunRow[]; // every earlier run at the place in the same role, any wing
  here: RunRow[]; // those of them in the same wing
  also: string[] | null;
  player: string;
  role: Role;
  metric: Metric;
  gear: { item: string; at: string }[]; // epics, by when they were first seen on them
  spells: (list: RunSpell[] | undefined, max: number) => Spell[];
};

export function progressOf({ run, before, earlier, here, also, player, role, metric, gear, spells }: Input): Progress {
  const me = low(player);
  const value = metric === "hps" ? "healing" : "damage";
  const rated = role === "dps"; // tanks and healers do what the fight needs
  const unit = metric.toUpperCase();
  const keyOf = (name: string) => low(bossName(name));

  const killCache = new Map<RunRow, Kill[]>();
  const killsIn = (r: RunRow): Kill[] => {
    let out = killCache.get(r);
    if (out) return out;
    // Listed as damage but healed the run: its numbers say nothing here
    const whole = r.data.group.find((p) => low(p.name) === me);
    const healed = rated && !!whole && whole.healing > whole.damage;
    out = healed ? [] : summarizeBosses(r, also).flatMap((b) => {
      const p = b.shown.players.find((x) => low(x.name) === me);
      if (!b.killed || !p || b.shown.duration < MIN_KILL_S) return [];
      const rate = Math.round(p[value] / b.shown.duration);
      const list = metric === "hps" ? p.healingSpells : p.damageSpells;
      return [{ key: keyOf(b.name), name: b.name, rate, seconds: b.shown.duration, spells: list ?? null, mark: { value: rate, runId: r.id, start: r.started_at } }];
    });
    killCache.set(r, out);
    return out;
  };
  const past = (r: RunRow, key: string) => earlier.filter((x) => x.started_at < r.started_at).flatMap((x) => killsIn(x).filter((k) => k.key === key));
  const deathsOn = (r: RunRow, b: { start: number; duration: number }) =>
    (r.data.deaths ?? []).filter((d) => low(d.name) === me && d.t >= b.start - 1 && d.t <= b.start + b.duration + 1).sort((a, b) => a.t - b.t);

  function goalsFor(r: RunRow): Goal[] {
    const out: Goal[] = [];
    const bosses = summarizeBosses(r, also);
    // The boss that ate the most time in failed pulls
    const failed = bosses
      .map((b) => ({ b, list: b.attempts.filter((a) => !a.kill && a.deaths > 0) }))
      .filter((x) => x.list.length)
      .sort((x, y) => y.list.reduce((n, a) => n + a.duration, 0) - x.list.reduce((n, a) => n + a.duration, 0))[0];
    if (failed) out.push({ kind: "clean", boss: failed.b.name, value: null, text: `Kill ${failed.b.name} without a wipe`, why: `${failed.list.length} ${failed.list.length === 1 ? "wipe" : "wipes"} there${failed.b.killed ? " before the kill" : ", and no kill"}.` });
    if (rated) {
      // Where getting back to their usual, or matching their best, adds most
      const gaps = killsIn(r).flatMap((k) => {
        const old = past(r, k.key).map((x) => x.rate);
        if (!old.length) return [];
        const usual = median(old);
        const best = Math.max(...old);
        const back = old.length >= 3 && k.rate < usual * 0.95;
        // One freak kill makes a poor goal: with enough of them, aim for
        // what they've reached in one kill of four
        const good = old.length >= 4 ? [...old].sort((a, b) => b - a)[Math.ceil(old.length / 4) - 1] : best;
        const to = Math.round(back ? usual : good);
        if (to < k.rate * 1.03) return [];
        return [{ k, to, gain: (to - k.rate) * k.seconds, why: `${num(k.rate)} on that run. ${num(to)} is ${back ? `their usual there, from ${old.length} earlier kills` : to < best ? `a good kill for them: they reached it in 1 of every 4 before` : `their best of ${old.length} earlier ${old.length === 1 ? "kill" : "kills"}`}.` }];
      });
      const top = gaps.sort((a, b) => b.gain - a.gain)[0];
      if (top) out.push({ kind: "rate", boss: top.k.name, value: top.to, text: `Do ${num(top.to)} ${unit} on ${top.k.name}`, why: top.why });
    }
    const died = bosses
      .map((b) => ({ b, n: b.attempts.filter((a) => a.kill).reduce((n, a) => n + deathsOn(r, a).length, 0) }))
      .filter((x) => x.n)
      .sort((a, b) => b.n - a.n)[0];
    if (died) out.push({ kind: "alive", boss: died.b.name, value: null, text: `Stay alive on ${died.b.name}`, why: "The group killed it, but they were dead for part of it." });
    return out;
  }

  // The last run's goals, held against this one
  const checks: Progress["checks"] = before
    ? goalsFor(before).map((g) => {
        const b = summarizeBosses(run, also).find((x) => keyOf(x.name) === keyOf(g.boss));
        if (!b) return { ...g, met: null, got: "Not fought this time" };
        if (g.kind === "clean") {
          const wipes = b.attempts.filter((a) => !a.kill && a.deaths > 0).length;
          return { ...g, met: b.killed && !wipes, got: `${b.killed ? "Killed" : "Not killed"}, ${wipes || "no"} ${wipes === 1 ? "wipe" : "wipes"}` };
        }
        if (g.kind === "alive") {
          const n = b.attempts.reduce((t, a) => t + deathsOn(run, a).length, 0);
          return { ...g, met: !n, got: n ? `Died ${n === 1 ? "once" : `${n} times`}` : "Never died there" };
        }
        const k = killsIn(run).find((x) => x.key === keyOf(g.boss));
        if (!k) return { ...g, met: null, got: b.killed ? "Too quick a kill to judge" : "Not killed this time" };
        return { ...g, met: k.rate >= g.value!, got: `${num(k.rate)} ${unit}` };
      })
    : [];

  const bosses: Progress["bosses"] = killsIn(run).flatMap((k) => {
    const old = past(run, k.key);
    if (!old.length) return [];
    // A best kill whose abilities were saved, for the side by side
    const best = old.reduce((a, b) => (b.rate > a.rate ? b : a));
    const own = summarizeBosses(run, also).find((b) => keyOf(b.name) === k.key)!;
    return [{ name: k.name, index: own.shownIndex, now: k.rate, seconds: k.seconds, usual: Math.round(median(old.map((x) => x.rate))), kills: old.length, best: { ...best.mark, seconds: best.seconds, spells: best.spells ? spells(best.spells, 25) : null } }];
  });

  // Lying dead during kills. What it cost is their own rate on that pull
  // while up, over the time they were down.
  const dead: Progress["dead"] = [];
  for (const b of summarizeBosses(run, also))
    for (const a of b.attempts) {
      if (!a.kill) continue;
      const pull: RunBoss = run.data.bosses[a.index];
      const end = a.start + a.duration;
      let down = 0;
      let until = a.start;
      for (const d of deathsOn(run, a)) {
        const from = Math.max(until, d.t);
        const up = (run.data.rezzes ?? []).filter((z) => low(z.who) === me && z.t >= d.t && z.t < end).sort((x, y) => x.t - y.t)[0]?.t ?? end;
        if (up <= from) continue;
        down += up - from;
        until = up;
      }
      if (down < 1) continue;
      const p = pull.players.find((x) => low(x.name) === me);
      const alive = a.duration - down;
      dead.push({ boss: b.name, down, of: a.duration, lost: rated && p && alive >= MIN_KILL_S ? Math.round((p[value] / alive) * down) : null });
    }

  // Each run's boss damage against their own usual, so an easy boss list
  // doesn't look like a good night
  const all = [run, ...here].sort((a, b) => a.started_at.localeCompare(b.started_at));
  const rates = new Map<string, number[]>();
  for (const r of all) for (const k of killsIn(r)) rates.set(k.key, [...(rates.get(k.key) ?? []), k.rate]);
  const form = !rated ? [] : all.flatMap((r) => {
    const list = killsIn(r).filter((k) => rates.get(k.key)!.length >= 3 && median(rates.get(k.key)!) > 0);
    const secs = list.reduce((n, k) => n + k.seconds, 0);
    if (secs < 30) return [];
    return [{ runId: r.id, start: r.started_at, index: Math.round((100 * list.reduce((n, k) => n + (k.rate / median(rates.get(k.key)!)) * k.seconds, 0)) / secs), bosses: list.length }];
  }).slice(-10);

  // Each epic once, from when it was first seen on them
  const fresh = [...gear].sort((a, b) => a.at.localeCompare(b.at)).filter((g, i, l) => l.findIndex((x) => x.item === g.item) === i);

  return {
    since: before ? { runId: before.id, start: before.started_at } : null,
    checks,
    goals: goalsFor(run),
    bosses,
    dead,
    kills: summarizeBosses(run, also).filter((b) => b.killed).length,
    rezzes: !!run.data.rezzes,
    form: form.length >= 3 ? form.map((f, i) => ({ ...f, gear: i ? fresh.filter((g) => g.at > form[i - 1].start && g.at <= f.start).map((g) => g.item) : [] })) : [],
  };
}
