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
export function checkRest() {
  if (Date.now() < restUntil) throw new Error(`Warcraft Logs: ${OUT} (waiting)`);
}
export function noteAnswer(status: number, errors?: { message: string }[]) {
  if (status === 429 || errors?.some((e) => e.message.includes(OUT))) restUntil = Date.now() + REST;
}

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
  const file = (a: A) => `wcl-last/${createHash("sha1").update(JSON.stringify([name, ...a.slice(0, same)])).digest("hex")}.json.gz`;
  const ask = stableCache(
    name,
    async (...a: A): Promise<R> => {
      const v = await fn(...a);
      await putGzJson(file(a), { v }).catch((e) => console.error(`wcl-last: ${e}`));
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
