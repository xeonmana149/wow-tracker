// The short review at the top of a run on the Performance page (2026-12-23,
// "start on the run coaching"): the one thing most worth fixing, what went
// well, and what changed since the player's last run there.
//
// Everything comes from the stored combat log, and only what it shows is
// said. It has no casts, buffs, positions or gear, so nothing here claims
// to know why someone died or did less damage: it names what hit them and
// which numbers moved, and leaves the reason to the players.

import type { Coach, CoachChange, Loot, Visit } from "../app/runs/review/model";
import { bossName } from "./foreverDungeons";
import { summarizeBosses, timeSplit, type Attempt, type BossSummary } from "./runBosses";
import { formatDuration, type RunBoss, type RunDeath, type RunPlayer, type RunRow, type RunSpell } from "./runs";
import type { Role } from "./runRole";

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const NTH = ["first", "second", "third"];

// Same-boss comparisons need this much fighting on both sides to mean much
const MIN_KILL_S = 10;
const MIN_SHARED_S = 45;
// Smaller differences than this happen between any two runs
const NOTABLE = 0.15;

const deathsIn = (run: RunRow, b: { start: number; duration: number }) =>
  (run.data.deaths ?? []).filter((d) => d.t >= b.start - 1 && d.t <= b.start + b.duration + 1).sort((a, b) => a.t - b.t);

// What did the most of the recorded damage before these deaths. Plain melee
// is only named when there was nothing else.
function hitBy(deaths: RunDeath[]): string[] {
  const by = new Map<string, number>();
  for (const d of deaths) for (const h of d.hits ?? []) by.set(h.spell, (by.get(h.spell) ?? 0) + h.amount);
  const all = [...by].sort((a, b) => b[1] - a[1]);
  const total = all.reduce((n, [, v]) => n + v, 0);
  const spells = all.filter(([s, v]) => !/^melee/i.test(s) && v >= total * 0.15).map(([s]) => s);
  return (spells.length ? spells : all.map(([s]) => s)).slice(0, 2);
}

const hitList = (d: RunDeath) => {
  const by = new Map<string, number>();
  for (const h of d.hits ?? []) by.set(h.spell, (by.get(h.spell) ?? 0) + h.amount);
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([spell, amount]) => ({ spell, amount }));
};

const critOf = (spells: RunSpell[] | undefined) => {
  const hits = (spells ?? []).reduce((n, s) => n + s.hits, 0);
  return hits >= 50 ? ((spells ?? []).reduce((n, s) => n + s.crits, 0) / hits) * 100 : null;
};

export type CoachInput = {
  run: RunRow;
  before: RunRow | null; // their last run here in the same role
  also: string[] | null; // the place's encounter list
  player: RunPlayer;
  role: Role;
  specs: { now: string | null; then: string | null };
  metric: "dps" | "hps";
  visits: Visit[];
  loot: Loot[] | null;
  gear: string[]; // epics they were first seen wearing between the two runs
};

export function coachRun({ run, before, also, player, role, specs, metric, visits, loot, gear }: CoachInput): Coach {
  const me = low(player.name);
  const first = player.name.split(" ")[0];
  const value = metric === "hps" ? "healing" : "damage";
  const unit = metric.toUpperCase();
  const pulls = run.data.bosses ?? [];
  const bosses = summarizeBosses(run, also);
  const mine = (b: RunBoss) => b.players.find((p) => low(p.name) === me);
  const shared = before ? sharedKills(run, before, also, me, value) : null;

  return {
    focus: wipeFocus() ?? deathFocus() ?? rateFocus(),
    good: good(),
    since: before ? { runId: before.id, start: before.started_at, ...changes(before) } : null,
  };

  // The boss that cost the most time in failed pulls, from its longest one
  function wipeFocus(): Coach["focus"] {
    // A failed pull nobody died in was more likely a reset than a wipe
    const failed = (b: BossSummary) => b.attempts.filter((a) => !a.kill && a.deaths > 0);
    const lost = (b: BossSummary) => failed(b).reduce((n, a) => n + a.duration, 0);
    const worst = bosses.filter((b) => failed(b).length).sort((a, b) => lost(b) - lost(a))[0];
    if (!worst) return null;
    const wipe = failed(worst).sort((a, b) => b.duration - a.duration)[0];
    const kill = worst.attempts.find((a) => a.kill) ?? null;
    const died = deathsIn(run, wipe);
    const early = died.slice(0, 2);
    const place = early.findIndex((d) => low(d.name) === me);
    const about = place >= 0 ? [early[place]] : early;
    const by = hitBy(about);
    const name = worst.name;
    const into = (d: RunDeath) => formatDuration(Math.max(0, d.t - wipe.start));
    const lead = place >= 0
      ? `${first} was the ${NTH[place]} to die on the longest wipe, ${into(early[place])} into a ${formatDuration(wipe.duration)} pull.`
      : early.length
        ? `On the longest wipe (${formatDuration(wipe.duration)}), ${list(early.map((d) => `${d.name} at ${into(d)}`))} died first.`
        : `The longest wipe lasted ${formatDuration(wipe.duration)}.`;
    return {
      title: by.length ? `${name}: watch out for ${list(by)}` : `${name} is the fight to work on`,
      why: [
        lead,
        by.length ? `${by.length > 1 ? "Those were" : "That was"} the biggest recorded damage just before.` : "",
        `${plural(failed(worst).length, "wipe")} here took ${formatDuration(lost(worst))}, not counting the runs back.`,
      ].filter(Boolean).join(" "),
      pull: { boss: worst.id, name, index: wipe.index, label: `Open the ${formatDuration(wipe.duration)} wipe` },
      deaths: early.map((d) => ({ name: d.name, into: Math.max(0, d.t - wipe.start), hits: hitList(d) })),
      versus: kill ? versus(wipe, kill) : null,
    };
  }

  // No wipes, but they went down more than once
  function deathFocus(): Coach["focus"] {
    const died = (run.data.deaths ?? []).filter((d) => low(d.name) === me);
    if (died.length < 2) return null;
    const onBoss = died.filter((d) => pulls.some((b) => d.t >= b.start - 1 && d.t <= b.start + b.duration + 1)).length;
    const by = hitBy(died);
    const where = !onBoss ? "all between bosses" : onBoss === died.length ? "all on bosses" : `${onBoss} on bosses, ${died.length - onBoss} between them`;
    return {
      title: `Fewer deaths: ${first} died ${died.length} times`,
      why: `${where[0].toUpperCase()}${where.slice(1)}.${by.length ? ` ${list(by)} did the most recorded damage just before those deaths.` : ""}`,
      pull: null,
      deaths: died.slice(-2).map((d) => ({ name: d.killer ? `By ${d.killer}` : player.name, into: Math.max(0, d.t - Date.parse(run.started_at) / 1000), hits: hitList(d) })),
      versus: null,
    };
  }

  // Less damage on the same bosses than last time. Not for tanks and
  // healers: what they do depends on how much the group gets hit.
  function rateFocus(): Coach["focus"] {
    if (role !== "dps" || !shared || shared.now >= shared.then * (1 - NOTABLE)) return null;
    const down = abilityShifts(before!).filter((s) => s.now < s.then)[0];
    return {
      title: `Boss damage was down ${Math.round((1 - shared.now / shared.then) * 100)}% on last time`,
      why: `${num(shared.now)} ${unit} against ${num(shared.then)} on the same ${plural(shared.bosses.length, "boss").replace("bosss", "bosses")}.${down ? ` Over the whole run, ${down.name} fell the most: ${num(down.then)} to ${num(down.now)} a second.` : ""}`,
      pull: null,
      deaths: [],
      versus: null,
    };
  }

  function versus(wipe: Attempt, kill: Attempt): NonNullable<NonNullable<Coach["focus"]>["versus"]> {
    const side = (a: Attempt) => {
      const b = pulls[a.index];
      const p = mine(b);
      return {
        length: a.duration,
        deaths: a.deaths,
        group: Math.round(b.players.reduce((n, x) => n + x.damage, 0) / Math.max(1, a.duration)),
        rate: p ? Math.round(p[value] / Math.max(1, a.duration)) : null,
        kicks: b.kicks ? b.kicks.length : null,
      };
    };
    return { wipe: side(wipe), kill: side(kill) };
  }

  function good(): string[] {
    // Wanted pieces and Need wins together on one line, else their best drop
    const got = (loot ?? [])
      .filter((l) => l.who && low(l.who) === me && l.q >= 3)
      .map((l) => {
        const roll = l.roll?.rows.find((r) => low(r.name) === me);
        const wanted = l.wanted.some((w) => low(w) === me);
        const need = roll?.pick === "need";
        const notes = [wanted ? "on their Pre-BiS list" : "", need && roll?.roll ? `Need ${roll.roll}` : ""].filter(Boolean);
        return { rank: wanted ? 0 : need ? 1 : 2, q: l.q, text: `${l.item}${notes.length ? ` (${notes.join(", ")})` : ""}` };
      })
      .sort((a, b) => a.rank - b.rank || b.q - a.q);
    const top = got.some((g) => g.rank < 2) ? got.filter((g) => g.rank < 2).slice(0, 4) : got.slice(0, 1);
    const drops = top.length ? [`Got ${list(top.map((g) => g.text))}`] : [];
    const rest: string[] = [];
    const here = visits.filter((v) => v.id !== run.id && v.start < run.started_at);
    const now = visits.find((v) => v.id === run.id);
    if (now && here.length) {
      if (role === "dps" && here.every((v) => v.rate < now.rate)) rest.push(`Their best ${unit} here so far: ${num(now.rate)}`);
      const clears = here.filter((v) => v.status === "full");
      if (now.status === "full" && clears.length && clears.every((v) => v.duration > now.duration)) rest.push(`Their fastest clear here so far: ${formatDuration(now.duration)}`);
    }
    const back = bosses.filter((b) => b.killed && b.wipes > 0).map((b) => b.name);
    if (back.length) rest.push(`The group came back to kill ${list(back)} after wiping`);
    const group = run.data.group.filter((p) => p.name);
    for (const [k, word] of [["interrupts", "interrupt"], ["dispels", "dispel"]] as const)
      if (player[k] >= 3 && group.every((p) => p === player || p[k] < player[k])) rest.push(`Most ${word}s in the group: ${player[k]}`);
    if (!player.deaths && group.some((p) => p.deaths > 0)) rest.push("Didn't die once");
    return [...drops, ...rest].slice(0, 4);
  }

  // Each ability's damage (or healing) a second over the time they were active
  function abilityShifts(then: RunRow) {
    const old = then.data.group.find((p) => low(p.name) === me);
    if (!old || old.active < 120 || player.active < 120) return [];
    const rates = (p: RunPlayer) => {
      const by = new Map<string, number>();
      for (const s of (metric === "hps" ? p.healingSpells : p.damageSpells) ?? []) by.set(s.name, (by.get(s.name) ?? 0) + s.amount / p.active);
      return by;
    };
    const a = rates(player);
    const b = rates(old);
    return [...new Set([...a.keys(), ...b.keys()])]
      .map((name) => ({ name, now: a.get(name) ?? 0, then: b.get(name) ?? 0 }))
      .filter((s) => Math.abs(s.now - s.then) >= Math.max(5, player[metric] * 0.03))
      .sort((x, y) => Math.abs(y.now - y.then) - Math.abs(x.now - x.then));
  }

  function changes(then: RunRow): { rows: CoachChange[]; notes: string[]; gear: string[] } {
    const old = then.data.group.find((p) => low(p.name) === me)!;
    const rows: CoachChange[] = [];
    const judged = role === "dps" ? "up" : null;
    if (shared) rows.push({ label: `${unit} on the same ${shared.bosses.length === 1 ? "boss" : `${shared.bosses.length} bosses`}`, then: num(shared.then), now: num(shared.now), pct: (shared.now / shared.then - 1) * 100, better: judged, hint: `${shared.bosses.join(", ")}: kills in both runs, added together` });
    if (old[metric]) rows.push({ label: `${unit} over the run`, then: num(old[metric]), now: num(player[metric]), pct: (player[metric] / old[metric] - 1) * 100, better: judged, hint: "Trash included, so bigger pulls raise it" });
    const crit = [old, player].map((p) => critOf(metric === "hps" ? p.healingSpells : p.damageSpells));
    if (crit[0] != null && crit[1] != null) rows.push({ label: "Crits", then: `${crit[0].toFixed(1)}%`, now: `${crit[1].toFixed(1)}%`, pct: null, better: null, hint: "Share of recorded hits, damage over time included" });
    rows.push({ label: "Deaths", then: String(old.deaths), now: String(player.deaths), pct: null, better: null, hint: `${player.name}'s own` });
    const time = [then, run].map((r) => timeSplit(r));
    rows.push({ label: "Run time", then: formatDuration(then.duration_s), now: formatDuration(run.duration_s), pct: null, better: null, hint: "The whole run, trash and breaks included" });
    rows.push({ label: "Time on bosses", then: formatDuration(time[0].bossTime), now: formatDuration(time[1].bossTime), pct: null, better: null, hint: "Wipes included" });
    for (const s of abilityShifts(then).slice(0, 3))
      rows.push({ label: `${s.name} a second`, then: num(s.then), now: num(s.now), pct: s.then >= 5 ? (s.now / s.then - 1) * 100 : null, better: judged, hint: "Over the whole run, while in combat" });

    const notes: string[] = [];
    const size = [then, run].map((r) => r.data.group.filter((p) => p.name).length);
    if (size[0] !== size[1]) notes.push(`${size[1]} players this time, ${size[0]} last time`);
    if (specs.now && specs.then && specs.now !== specs.then) notes.push(`${specs.now} this time, ${specs.then} last time`);
    const killed = (r: RunRow) => new Set(summarizeBosses(r, also).filter((b) => b.killed).map((b) => bossName(b.name)));
    const [a, b] = [killed(then), killed(run)];
    const added = [...b].filter((x) => !a.has(x));
    const skipped = [...a].filter((x) => !b.has(x));
    if (added.length) notes.push(`Also killed ${list(added)} this time`);
    if (skipped.length) notes.push(`Didn't kill ${list(skipped)} this time`);
    return { rows, notes, gear };
  }
}

// Damage or healing a second over the bosses killed in both runs
function sharedKills(run: RunRow, before: RunRow, also: string[] | null, me: string, value: "damage" | "healing") {
  const kills = (r: RunRow) => {
    const out = new Map<string, { amount: number; seconds: number }>();
    for (const b of summarizeBosses(r, also)) {
      const p = b.shown.players.find((x) => low(x.name) === me);
      if (b.killed && p && b.shown.duration >= MIN_KILL_S) out.set(b.name, { amount: p[value], seconds: b.shown.duration });
    }
    return out;
  };
  const a = kills(run);
  const b = kills(before);
  const bosses = [...a.keys()].filter((k) => b.has(k));
  const sum = (m: typeof a) => bosses.reduce((t, k) => ({ amount: t.amount + m.get(k)!.amount, seconds: t.seconds + m.get(k)!.seconds }), { amount: 0, seconds: 0 });
  const [now, then] = [sum(a), sum(b)];
  if (now.seconds < MIN_SHARED_S || then.seconds < MIN_SHARED_S || !then.amount) return null;
  return { bosses, now: now.amount / now.seconds, then: then.amount / then.seconds };
}
