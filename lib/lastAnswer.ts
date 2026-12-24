// Server only. Big answers that take seconds to put together (2026-12-24),
// kept in our own storage: the last one is shown at once, and a newer one is
// made behind the page. Next's cache couldn't do it. It skips every cache
// used inside a cached function, and an answer with something missing was
// never saved, so each visit started over while Warcraft Logs said no.

import "server-only";
import { after } from "next/server";
import { getGzJson, putGzJson } from "./marketStore";

type Kept<T> = { key: string; must: string; at: number; whole: boolean; v: T };
const PARTIAL_MS = 5 * 60_000; // an answer with something missing is tried again after this

// key: changes when there's something new to show. must: an answer kept under
// another one is never shown. Change the name when the answer's shape changes.
export function lastAnswer<T>(name: string, build: () => Promise<{ whole: boolean; v: T }>, freshMs: number) {
  const file = `last/${name}.json.gz`;
  let held: Kept<T> | null = null;
  let making: { id: string; got: Promise<Kept<T>> } | null = null;

  const good = (k: Kept<T>, key: string) => k.key === key && Date.now() - k.at < (k.whole ? freshMs : PARTIAL_MS);
  const make = (key: string, must: string) => {
    const id = `${key} ${must}`;
    if (making?.id === id) return making.got;
    const got = (async () => {
      const b = await build();
      const had = held;
      // One with something missing doesn't replace a complete one
      const now: Kept<T> = !b.whole && had?.whole && had.key === key && had.must === must ? { ...had, at: Date.now() - freshMs + PARTIAL_MS } : { key, must, at: Date.now(), whole: b.whole, v: b.v };
      held = now;
      await putGzJson(file, now).catch((e) => console.error(`last ${name}:`, e));
      return now;
    })().finally(() => {
      if (making?.id === id) making = null;
    });
    making = { id, got };
    return got;
  };
  const behind = (key: string, must: string) => {
    const go = () => make(key, must).then(() => {}, (e) => console.error(`last ${name}:`, e));
    try {
      after(go);
    } catch {
      void go(); // not in a request
    }
  };

  return async (key: string, must: string): Promise<{ whole: boolean; v: T }> => {
    if (!held || held.must !== must || !good(held, key)) {
      const f = await getGzJson<Kept<T>>(file);
      if (f && f.at > (held?.at ?? 0)) held = f;
    }
    const had = held;
    if (!had || had.must !== must) return make(key, must);
    if (!good(had, key)) behind(key, must);
    return had;
  };
}
