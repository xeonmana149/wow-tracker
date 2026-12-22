import { wholePlace } from "./instanceWings";
import type { RunRow } from "./runs";

// Server only (reads FOREVERLOGS_API_KEY). Parses from Forever Logs (2026-12-03, "use Forever Logs now"). Their public
// API hands out, per boss, class and spec, the DPS/HPS it takes to reach the
// 10th..99th percentile of every kill uploaded there. Our runs come from our
// own combat-log parser, so a boss kill here is scored by placing each
// player's DPS (or HPS for healers) on that curve.
//
// Terms: showing this data needs a visible link back to foreverlogs.gg
// (FOREVER_LOGS_URL) and no bulk copying, so responses are only cached (30
// minutes, which is what the API itself says) and never stored.

export const FOREVER_LOGS_URL = "https://foreverlogs.gg";
const API = `${FOREVER_LOGS_URL}/api/public/v1`;
const STATS_TTL = 1800;

type FlBoss = { boss_id: number; name: string; location: string | null; instance_type: string | null };
type SpecStats = { avg: number; median: number; max: number; min: number; total_parses: number; percentiles: Record<string, number> };
type ClassStats = { class_avg: number; class_median: number; class_max: number; total_parses: number; specs: Record<string, SpecStats> };
type Metric = "avg_dps" | "avg_hps";

export type Parse = {
  player: string;
  className: string;
  metric: "dps" | "hps";
  amount: number; // per second on this boss
  percent: number; // 0..100
  pool: number; // kills of that class on Forever Logs behind the number
};

export type BossParses = { index: number; boss: string; location: string; bossId: number; duration: number; parses: Parse[] };

async function flGet<T>(path: string, revalidate: number): Promise<T | null> {
  const key = process.env.FOREVERLOGS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      next: { revalidate },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z0-9]/g, "");

async function bosses(): Promise<FlBoss[]> {
  const res = await flGet<{ bosses: FlBoss[] }>("/bosses", 86400);
  return res?.bosses ?? [];
}

async function activePhase(): Promise<number | null> {
  const res = await flGet<{ phases: { phase_number: number; is_active: boolean }[] }>("/phases", 3600);
  const phases = res?.phases ?? [];
  return (phases.find((p) => p.is_active) ?? phases[phases.length - 1])?.phase_number ?? null;
}

// Their boss for one of ours: same name, and the instance if it can tell
// two apart ("The Deadmines" here is "Deadmines" there).
function matchBoss(list: FlBoss[], instance: string, name: string): FlBoss | null {
  const n = norm(name);
  const sameName = list.filter((b) => norm(b.name) === n);
  if (sameName.length <= 1) return sameName[0] ?? null;
  const inst = norm(instance);
  return sameName.find((b) => b.location && (norm(b.location).includes(inst) || inst.includes(norm(b.location)))) ?? sameName[0];
}

async function bossStats(location: string, bossId: number, metric: Metric): Promise<Record<string, ClassStats> | null> {
  const phase = await activePhase();
  if (phase == null) return null;
  const q = new URLSearchParams({ phase: String(phase), difficulty: "all", location, bossId: String(bossId), metric });
  const res = await flGet<{ statistics: Record<string, ClassStats> }>(`/statistics?${q}`, STATS_TTL);
  return res?.statistics ?? null;
}

// Where a value lands on one spec's curve (p10..p99 plus its min and max).
function specPercent(value: number, s: SpecStats): number {
  const points: [number, number][] = [[0, Math.min(s.min ?? 0, s.percentiles.p10 ?? Infinity)]];
  for (const [k, v] of Object.entries(s.percentiles)) points.push([Number(k.slice(1)), v]);
  points.push([100, s.max]);
  points.sort((a, b) => a[0] - b[0]);
  if (value >= points[points.length - 1][1]) return 100;
  // The highest point at or below the value (ties count as beaten), then
  // part of the way to the next one.
  let i = -1;
  for (let j = 0; j < points.length; j++) if (points[j][1] <= value) i = j;
  if (i < 0) return 0;
  const [p0, v0] = points[i];
  const next = points[i + 1];
  if (!next || next[1] <= v0) return p0;
  return Math.max(0, Math.min(100, p0 + ((value - v0) / (next[1] - v0)) * (next[0] - p0)));
}

// Our log doesn't say which spec a player was, so the class's specs are
// blended by how many kills each has behind it.
function classPercent(value: number, c: ClassStats): { percent: number; pool: number } | null {
  const specs = Object.values(c.specs ?? {}).filter((s) => s.total_parses > 0);
  const pool = specs.reduce((n, s) => n + s.total_parses, 0);
  if (!pool) return null;
  const percent = specs.reduce((sum, s) => sum + specPercent(value, s) * s.total_parses, 0) / pool;
  return { percent: Math.round(percent), pool };
}

// Every boss kill in a run, with a parse for each player whose class we know
// (tracked characters, by name - classOf).
export async function runParses(run: RunRow, classOf: (name: string) => string | null | undefined): Promise<BossParses[]> {
  if (!process.env.FOREVERLOGS_API_KEY) return [];
  const list = await bosses();
  const out: BossParses[] = [];
  for (const [index, b] of (run.data.bosses ?? []).entries()) {
    if (!b.kill || b.duration < 5) continue;
    const fl = matchBoss(list, run.instance, b.name);
    if (!fl || !fl.location) continue;
    const healingTotal = b.players.reduce((n, p) => n + p.healing, 0);
    const parses: Parse[] = [];
    const statsFor: Partial<Record<Metric, Record<string, ClassStats> | null>> = {};
    for (const p of b.players) {
      const className = classOf(p.name);
      if (!className) continue;
      // Healers by what they did on this boss: more healing than damage,
      // and a real share of the group's healing.
      const healer = p.healing > p.damage && p.healing > healingTotal * 0.2;
      const metric: Metric = healer ? "avg_hps" : "avg_dps";
      if (!(metric in statsFor)) statsFor[metric] = await bossStats(fl.location, fl.boss_id, metric);
      const cls = statsFor[metric]?.[className];
      const amount = (healer ? p.healing : p.damage) / b.duration;
      if (!cls || amount <= 0) continue;
      const scored = classPercent(amount, cls);
      if (!scored) continue;
      parses.push({ player: p.name, className, metric: healer ? "hps" : "dps", amount, ...scored });
    }
    if (parses.length) {
      parses.sort((a, b2) => b2.percent - a.percent);
      out.push({ index, boss: fl.name, location: fl.location, bossId: fl.boss_id, duration: b.duration, parses });
    }
  }
  return out;
}

// Every boss Forever Logs lists for an instance, by our instance name, or
// null when it has none under that exact name (Forever's own instances, or
// "Blackrock Spire", which it splits into Lower and Upper).
export async function instanceBossList(instance: string): Promise<string[] | null> {
  const list = await bosses();
  const at = (place: string) => list.filter((b) => b.location && norm(b.location) === norm(place)).map((b) => b.name);
  const own = at(instance);
  const names = own.length ? own : at(wholePlace(instance));
  return names.length ? names : null;
}

export { parseColor } from "./parseColors";
