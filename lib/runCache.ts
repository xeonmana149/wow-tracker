// Server only. Every dungeon and raid run, kept in memory per server copy
// (2026-12-18, Supabase egress over the free plan's 5 GB). The Performance
// page read all runs with their combat data - 7.9 MB - on every view, ~400
// times a day, and the character, run and parse pages did the same in
// smaller pieces. The whole table is small (93 runs then), so one copy is
// kept and only downloaded again when a run is added or removed: a cheap
// check (how many runs, and the newest one's time) runs at most once a minute.
// Uploads only ever insert new runs (api/runs ignores duplicates); edits made
// by hand are picked up within MAX_AGE.

import { stableCache } from "./stableCache";
import { supabase } from "./supabase";

// Every column but user_id, plus the character it was logged by
const COLUMNS =
  "id, run_key, character_id, instance, instance_id, difficulty, kind, started_at, ended_at, duration_s, kills, bosses_killed, deaths, group_size, created_at, addon_at:data->addonAt, characters(name, class)";
const CHECK_EVERY = 60 * 1000;
const MAX_AGE = 30 * 60 * 1000;
// The combat data (2026-12-22): only loot the addons saw is added after a run
// is stored, which stamps it (addonAt, lib/runAddon), so each version is
// read from the database once and kept in Vercel's data cache, which every
// server copy and release shares. All of it in one query had grown to 9.7 MB,
// and the database cut it off when several new servers asked at once after a
// release, leaving pages with no runs. A few runs to an entry, oldest first
// so new runs don't reshuffle them; an entry can hold 2 MB.
const PER_ENTRY = 4;
const AT_ONCE = 4;
const TRIES = 3;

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

export async function runsSignature(): Promise<string | null> {
  const [{ count, error: e1 }, { data, error: e2 }] = await Promise.all([
    supabase.from("instance_runs").select("id", { count: "exact", head: true }),
    // Loot reaches the newest runs a little after they're stored
    supabase.from("instance_runs").select("created_at, addon_at:data->addonAt").order("created_at", { ascending: false }).limit(8),
  ]);
  if (e1 || e2) return null;
  return `${count ?? 0}|${JSON.stringify(data ?? [])}`;
}

const runData = stableCache(
  "run-data-2",
  // "id" or "id@when its loot was attached", with commas between
  async (keys: string) => {
    const { data, error } = await supabase.from("instance_runs").select("id, data").in("id", keys.split(",").map((k) => k.split("@")[0]));
    if (error) throw new Error(error.message); // not cached
    return (data ?? []) as { id: string; data: CachedRun["data"] }[];
  },
  30 * 86400
);

async function entry(keys: string) {
  for (let n = 1; n <= TRIES; n++) {
    try {
      return await runData(keys);
    } catch (e) {
      console.error(`Run data didn't load (try ${n}): ${String(e)}`);
      if (n < TRIES) await new Promise((r) => setTimeout(r, 500 * n));
    }
  }
  return null;
}

async function load(sig: string): Promise<Mem | null> {
  const list: CachedRun[] = [];
  for (let from = 0; ; from += 1000) {
    const ask = () => supabase.from("instance_runs").select(COLUMNS).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
    let { data, error } = await ask();
    // The database can be slow to wake to this and cut it off; the next try is quick
    for (let n = 1; error && n < TRIES; n++) {
      console.error(`The list of runs didn't load (try ${n}): ${error.message}`);
      await new Promise((r) => setTimeout(r, 500 * n));
      ({ data, error } = await ask());
    }
    if (error) return null;
    list.push(...((data ?? []) as unknown as CachedRun[]));
    if (!data || data.length < 1000) break;
  }
  const entries: string[] = [];
  for (let i = 0; i < list.length; i += PER_ENTRY) entries.push(list.slice(i, i + PER_ENTRY).map((r) => (r.addon_at ? `${r.id}@${r.addon_at}` : r.id)).join(","));
  const byId = new Map<string, CachedRun["data"]>();
  let failed = false;
  let next = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (next < entries.length && !failed) {
        const got = await entry(entries[next++]);
        if (!got) failed = true;
        else for (const r of got) byId.set(r.id, r.data);
      }
    })
  );
  // What did load stays cached, so the next try only needs the rest
  if (failed) return null;
  const rows = list
    .filter((r) => byId.has(r.id))
    .map((r) => ({ ...r, data: byId.get(r.id)! }))
    .sort((a, b) => b.started_at.localeCompare(a.started_at) || a.id.localeCompare(b.id));
  const now = Date.now();
  return { rows, sig, at: now, checked: now };
}

// False when the runs have never loaded here, which isn't "no runs"
export const runsLoaded = () => mem !== null;

async function current(): Promise<CachedRun[]> {
  const now = Date.now();
  if (mem && now - mem.checked < CHECK_EVERY) return mem.rows;
  if (!loading) {
    loading = (async () => {
      const sig = await runsSignature();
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
