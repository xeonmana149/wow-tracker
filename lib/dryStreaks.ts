// Server-only. Dry streaks (2026-12-24, from the site review): how many
// times someone has helped kill a boss without the item they need dropping.
//
// Only kills whose loot an addon recorded count, the same as the collection
// log, and every boss that can drop the item counts. A streak ends when the
// item drops, whoever wins it. It looks back only: the next kill has the
// same chance as the one before.

import "server-only";
import { collectionLog, haveOf, placeLog, type BossLog, type CollectionLog, type LogPerson } from "./collectionLog";
import { sameBoss } from "./foreverDungeons";
import { plannerData } from "./goals";
import type { PlannerData } from "./goalTypes";
import { itemSourcesForever, warmDrops } from "./itemSources";

type Dry = {
  place: string;
  key: string; // the place's page in the collection log
  bosses: string[]; // that can drop it, and they've killed
  kills: number; // since it last dropped
  chance: number | null; // percent a kill, when every boss has the same
  classic: boolean; // a chance is Classic's, not Wowhead's for Forever
  odds: number | null; // share of people who'd still be without it by now
  drops: number; // times it dropped with them there
  newest: { run: string; at: number }; // the latest kill
};
export type Streak = Dry & {
  person: { id: string; name: string; userId: string | null; owner: string; suggested: boolean };
  item: { id: number; name: string; color: string | null };
};

type Places = Map<string, BossLog[]>;

async function dryFor(then: CollectionLog, person: LogPerson, itemId: number, cache: Places): Promise<Dry | null> {
  let sources: { name: string; chance: number | null; forever?: boolean }[] | null = null;
  let best: Dry | null = null;
  for (const place of then.places) {
    if (!place.bosses.some((b) => b.loot.some((i) => i.id === itemId))) continue;
    const log = cache.get(place.key) ?? placeLog(then, place, person);
    cache.set(place.key, log);
    const rows = log.flatMap((b) => {
      const row = b.newest && b.items.find((i) => i.item.id === itemId);
      return row && row.dry ? [{ b, row, at: b.newest! }] : [];
    });
    if (!rows.length) continue;
    sources ??= (await itemSourcesForever(itemId)).sources.flatMap((s) => (s.kind === "drop" ? [{ name: s.name, chance: s.chance, forever: s.forever }] : []));
    const from = rows.map((r) => sources!.find((s) => sameBoss(r.b.name, s.name) || sameBoss(s.name, r.b.name)));
    const chances = from.map((s) => s?.chance ?? null);
    // Wowhead's list leaves out the smallest chances. Without those the wait
    // looks a little less unusual than it is, never more.
    const known = chances.every((c) => c !== null);
    const listed = rows.reduce((n, r, i) => n + (chances[i] !== null ? r.row.dry : 0), 0);
    const kills = rows.reduce((n, r) => n + r.row.dry, 0);
    const dry: Dry = {
      place: place.name,
      key: place.key,
      bosses: rows.map((r) => r.b.name),
      kills,
      chance: known && new Set(chances).size === 1 ? chances[0] : null,
      classic: from.some((s) => s?.chance != null && !s.forever),
      odds: listed * 2 >= kills ? rows.reduce((n, r, i) => n * Math.pow(1 - Math.min(chances[i] ?? 0, 100) / 100, r.row.dry), 1) : null,
      drops: Math.max(...rows.map((r) => r.row.seen)),
      newest: rows.map((r) => r.at).reduce((a, b) => (b.at > a.at ? b : a)),
    };
    if (!best || dry.kills > best.kills) best = dry;
  }
  return best;
}

const before = (log: CollectionLog, until: number): CollectionLog => ({ ...log, runs: log.runs.filter((r) => r.at < until) });

// What each level 60 still needs, as it stood at a moment, unluckiest first
export async function streaksAt(log: CollectionLog, data: PlannerData, until = Infinity): Promise<Streak[]> {
  const then = before(log, until);
  await warmDrops(data.people.flatMap((p) => p.goals.map((g) => g.itemId)));
  const all = await Promise.all(
    data.people.map(async (p) => {
      const person = log.people.find((x) => x.id === p.id);
      if (!person) return [];
      const have = haveOf(log, p.name);
      const cache: Places = new Map();
      const out: Streak[] = [];
      for (const g of p.goals) {
        const got = have.get(g.itemId);
        if ((got && (got.at === null || got.at < until)) || out.some((s) => s.item.id === g.itemId)) continue;
        const dry = await dryFor(then, person, g.itemId, cache);
        if (dry) out.push({ ...dry, person: { id: p.id, name: p.name, userId: p.userId, owner: p.owner, suggested: p.from === "set" }, item: { id: g.itemId, name: g.name, color: g.color } });
      }
      return out;
    })
  );
  return all.flat().sort((a, b) => (a.odds ?? 1) - (b.odds ?? 1) || b.kills - a.kills || a.item.name.localeCompare(b.item.name));
}

export async function dryStreaks(until?: number): Promise<Streak[]> {
  const [log, data] = await Promise.all([collectionLog(), plannerData()]);
  return streaksAt(log, data, until);
}

// "about 1 in 3", for how many would be this unlucky
export const oneIn = (odds: number) => `about 1 in ${Math.max(2, Math.round(1 / odds)).toLocaleString("en-US")}`;
export const fromWhom = (s: Pick<Dry, "bosses" | "place">) => (s.bosses.length === 1 ? s.bosses[0] : `bosses in ${s.place}`);
