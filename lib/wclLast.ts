// Server only. What the site does when Warcraft Logs' hourly allowance is
// used up (2026-12-24): stop asking for a while, and show the last answer
// it gave. Answers filed under a time slot (how fresh they must be) can't be
// found again once the slot has passed, so the newest one is also kept as a
// small file in our storage, only read when Warcraft Logs can't answer.

import { createHash } from "node:crypto";
import { getGzJson, putGzJson } from "./marketStore";
import { stableCache } from "./stableCache";

// A refused question still costs a point, so nothing is asked for 5 minutes
export const OUT = "no database points remaining";
const REST = 5 * 60_000;
let restUntil = 0;

// Warcraft Logs says no at about 300 points an hour, well before the 1000 it
// allows on paper. Every question also asks how much is spent, so the big
// raid boards can stop early and leave the rest for our own parses. Testing
// on this computer spends the live site's points, so it stops earlier still.
const LOCAL_MOST = 150;
export const BOARDS_MOST = 150;
let spent = { points: 0, until: 0 };
export const withSpent = (query: string) => query.replace(/\}\s*$/, " rateLimitData { pointsSpentThisHour pointsResetIn } }");
export function noteSpent(data: unknown) {
  const r = (data as { rateLimitData?: { pointsSpentThisHour?: number; pointsResetIn?: number } } | null | undefined)?.rateLimitData;
  if (r?.pointsSpentThisHour != null) spent = { points: r.pointsSpentThisHour, until: Date.now() + (r.pointsResetIn ?? 0) * 1000 };
}
export function checkRest(most = Infinity) {
  const now = Date.now();
  if (now < restUntil) throw new Error(`Warcraft Logs: ${OUT} (waiting)`);
  const cap = process.env.NODE_ENV === "development" ? Math.min(most, LOCAL_MOST) : most;
  if (now < spent.until && spent.points >= cap) throw new Error(`Warcraft Logs: ${OUT} (saving the rest)`);
}
export function noteAnswer(status: number, errors?: { message: string }[]) {
  if (status === 429 || errors?.some((e) => e.message.includes(OUT))) restUntil = Date.now() + REST;
}

const fileOf = (name: string, asked: unknown[]) => `wcl-last/${createHash("sha1").update(JSON.stringify([name, ...asked])).digest("hex")}.json.gz`;

const readLast = stableCache(
  "wcl-last",
  async (file: string): Promise<{ v: unknown }> => {
    const kept = await getGzJson<{ v: unknown }>(file);
    if (!kept) throw new Error("no earlier answer"); // thrown, so not cached
    return kept;
  },
  600
);

// stableCache, plus the last good answer. The first `same` arguments say what
// is asked; any after them are only the time slot. `stale` is true when the
// answer is an earlier one. An earlier "nothing found" isn't used.
export function keptCache<A extends (string | number | null)[], R>(name: string, same: number, fn: (...a: A) => Promise<R>, seconds: number) {
  const file = (a: A) => fileOf(name, a.slice(0, same));
  const ask = stableCache(
    name,
    async (...a: A): Promise<R> => {
      const v = await fn(...a);
      await putGzJson(file(a), { v, at: Date.now() }).catch((e) => console.error(`wcl-last: ${e}`));
      return v;
    },
    seconds
  );
  return async (...a: A): Promise<{ v: R; stale: boolean }> => {
    try {
      return { v: await ask(...a), stale: false };
    } catch (e) {
      const last = await readLast(file(a)).catch(() => null);
      if (!last || last.v == null || (Array.isArray(last.v) && !last.v.length)) throw e;
      return { v: last.v as R, stale: true };
    }
  };
}

// Answers about raids that are over (2026-12-24): the file in our storage is
// what's used, for as long as the caller says it's good, and Warcraft Logs is
// only asked after that. Next's cache alone lost them to releases and ran out
// for every raid at once, so a whole hour's allowance went on asking again
// about raids weeks old. An empty answer counts while it's good.
type Stored = { v: unknown; at: number };
const FIRST_KEPT = Date.parse("2026-12-24T03:25:00Z"); // files from before they had a time
const held = new Map<string, Stored>();
const asking = new Map<string, Promise<unknown>>();
// 0.8 to 1.2 by name, so answers asked for together don't run out together
const spread = (file: string) => 0.8 + (parseInt(file.slice(9, 13), 16) / 0xffff) * 0.4;

export function storedCache<A extends (string | number | null)[], R>(name: string, fn: (...a: A) => Promise<R>) {
  return async (goodForMs: number, ...a: A): Promise<R> => {
    const file = fileOf(name, a);
    const good = (s: Stored | undefined) => !!s && Date.now() - s.at < goodForMs * spread(file);
    let had = held.get(file);
    if (!good(had)) {
      const kept = await getGzJson<{ v: unknown; at?: number }>(file);
      if (kept && (kept.at ?? FIRST_KEPT) >= (had?.at ?? 0)) held.set(file, (had = { v: kept.v, at: kept.at ?? FIRST_KEPT }));
    }
    if (had && good(had)) return had.v as R;
    let ask = asking.get(file) as Promise<R> | undefined;
    if (!ask) {
      ask = (async () => {
        const v = await fn(...a);
        const now = { v, at: Date.now() };
        held.set(file, now);
        await putGzJson(file, now).catch((e) => console.error(`wcl-last: ${e}`));
        return v;
      })().finally(() => asking.delete(file));
      asking.set(file, ask);
    }
    try {
      return await ask;
    } catch (e) {
      // An earlier "nothing found" isn't used past its time
      if (!had || had.v == null || (Array.isArray(had.v) && !had.v.length)) throw e;
      return had.v as R;
    }
  };
}
