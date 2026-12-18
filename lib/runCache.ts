// Server only. Every dungeon and raid run, kept in memory per server copy
// (2026-12-18, Supabase egress over the free plan's 5 GB). The Performance
// page read all runs with their combat data - 7.9 MB - on every view, ~400
// times a day, and the character, run and parse pages did the same in
// smaller pieces. The whole table is small (93 runs then), so one copy is
// kept and only downloaded again when a run is added or removed: a cheap
// check (how many runs, and the newest one's time) runs at most once a minute.
// Uploads only ever insert new runs (api/runs ignores duplicates); edits made
// by hand are picked up within MAX_AGE.

import { supabase } from "./supabase";

// Every column but user_id, plus the character it was logged by
const COLUMNS =
  "id, run_key, character_id, instance, instance_id, difficulty, kind, started_at, ended_at, duration_s, kills, bosses_killed, deaths, group_size, created_at, data, characters(name, class)";
const CHECK_EVERY = 60 * 1000;
const MAX_AGE = 30 * 60 * 1000;
const PAGE = 500;

// A row as stored, newest first. Callers cast to their own row type.
export type CachedRun = Record<string, unknown> & {
  id: string;
  character_id: string;
  instance: string;
  started_at: string;
  ended_at: string;
  bosses_killed: number;
  data: Record<string, unknown> | null;
};

type Mem = { rows: CachedRun[]; sig: string; at: number; checked: number };
let mem: Mem | null = null;
let loading: Promise<Mem | null> | null = null;

async function signature(): Promise<string | null> {
  const [{ count, error: e1 }, { data, error: e2 }] = await Promise.all([
    supabase.from("instance_runs").select("id", { count: "exact", head: true }),
    supabase.from("instance_runs").select("created_at").order("created_at", { ascending: false }).limit(1),
  ]);
  if (e1 || e2) return null;
  return `${count ?? 0}|${(data?.[0] as { created_at?: string } | undefined)?.created_at ?? ""}`;
}

async function load(sig: string): Promise<Mem | null> {
  const rows: CachedRun[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("instance_runs")
      .select(COLUMNS)
      .order("started_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return null;
    rows.push(...((data ?? []) as unknown as CachedRun[]));
    if (!data || data.length < PAGE) break;
  }
  const now = Date.now();
  return { rows, sig, at: now, checked: now };
}

async function current(): Promise<CachedRun[]> {
  const now = Date.now();
  if (mem && now - mem.checked < CHECK_EVERY) return mem.rows;
  if (!loading) {
    loading = (async () => {
      const sig = await signature();
      if (mem && sig && sig === mem.sig && Date.now() - mem.at < MAX_AGE) {
        mem.checked = Date.now();
        return mem;
      }
      const fresh = await load(sig ?? "");
      if (fresh) mem = fresh;
      else if (mem) mem.checked = Date.now(); // keep serving the last copy
      return mem;
    })().finally(() => {
      loading = null;
    });
  }
  const got = await loading;
  return got?.rows ?? [];
}

// The runs that pass `keep`, newest first, at most `limit` of them. Each is a
// copy, so pages can change what they get without touching the shared one.
export async function cachedRuns(keep: (r: CachedRun) => boolean = () => true, limit = Infinity): Promise<CachedRun[]> {
  const rows = await current();
  const out: CachedRun[] = [];
  for (const r of rows) {
    if (out.length >= limit) break;
    if (keep(r)) out.push(r);
  }
  return structuredClone(out);
}
