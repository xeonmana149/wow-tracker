// Server-only. The week's MVP (2026-12-24, instead of voting for one): a
// score out of 100 from what each player did. Every part has a weight. The
// best at it gets all of that part's points and everyone else their share.
// `par` is how much it takes to be worth the full points, so a single kill
// nobody else had isn't. Gold has none, as that would give amounts away.

import "server-only";
import { during, STAT, type WeekData } from "./competitions";
import type { WeekResult } from "./competitionTypes";
import { summarizeBosses } from "./runBosses";
import { lootOf } from "./runReview";
import { isRaid } from "./runs";

export type MvpPart = { key: string; name: string; weight: number; rule: string; scores: Record<string, { points: number; text: string }> };
export type Mvp = { who: string[]; points: number; table: { player: string; points: number; best: string[] }[]; parts: MvpPart[] };

// Everyone gets these: disenchanting and daily turn-ins
const COMMON = /\bShard$|^Sealed .+ Writ$/;
// Under this nobody has done enough to be called one
const ENOUGH = 15;
const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// done: levels and achievements each player posted that week
export function mvpOf(d: WeekData, w: WeekResult, done: (user: string) => { levels: number; deeds: number }): Mvp {
  const byName = new Map(d.chars.map((c) => [low(c.name), c]));
  const gains = d.gains[w.week] ?? {};
  const gained = (user: string, ids: readonly number[]) => d.chars.reduce((n, c) => (c.user === user ? n + ids.reduce((m, s) => m + (gains[`${c.id}|${s}`] ?? 0), 0) : n), 0);
  const comp = (key: string, user: string) => w.competitions.find((c) => c.key === key)?.entries.find((e) => e.player === user);

  const bosses = new Map<string, { all: number; raid: number }>();
  const blues = new Map<string, number>();
  for (const r of d.runs) {
    if (!during(w, Date.parse(r.started_at) / 1000)) continue;
    const logs = [r, ...r.alsoLoggedBy];
    const group = [...new Map(logs.flatMap((l) => l.data.group).map((p) => [low(p.name), p])).values()];
    const users = new Set(group.flatMap((p) => byName.get(low(p.name)) ?? []).map((c) => c.user));
    const kills = summarizeBosses(r).filter((b) => b.attempts.some((a) => a.kill)).length;
    for (const u of users) {
      const b = bosses.get(u) ?? { all: 0, raid: 0 };
      bosses.set(u, { all: b.all + kills, raid: b.raid + (isRaid(r) ? kills : 0) });
    }
    for (const x of lootOf(Object.assign({}, ...logs.map((l) => l.data.addon ?? {})), group).rows) {
      // One each: ammo and the like comes 200 at a time
      const c = x.q === 3 && !COMMON.test(x.item) ? byName.get(low(x.who)) : null;
      if (c) blues.set(c.user, (blues.get(c.user) ?? 0) + 1);
    }
  }

  const goldAll = d.players.reduce((n, p) => n + gained(p.id, STAT.gold), 0);
  const DEFS: { key: string; name: string; weight: number; par: number; rule: string; of: (u: string) => [number, string] }[] = [
    { key: "gold", name: "Gold made", weight: 20, par: 0, rule: "Looted, and earned from vendors, quests and auctions. Only shares are shown.", of: (u) => {
      const n = gained(u, STAT.gold);
      const pct = goldAll ? Math.round((100 * n) / goldAll) : 0;
      return [n, `${pct < 1 ? "under 1" : pct}% of it`];
    } },
    { key: "bosses", name: "Bosses beaten", weight: 15, par: 15, rule: "On logged runs. Raid bosses count twice.", of: (u) => {
      const b = bosses.get(u) ?? { all: 0, raid: 0 };
      return [b.all + b.raid, `${plural(b.all, "boss", "bosses")}${b.raid ? `, ${b.raid} in raids` : ""}`];
    } },
    { key: "loot", name: "Loot", weight: 15, par: 6, rule: "Epics count 3 and rares from logged runs count 1.", of: (u) => {
      const e = gained(u, STAT.epics);
      const b = blues.get(u) ?? 0;
      return [3 * e + b, [e && plural(e, "epic"), b && plural(b, "rare")].filter(Boolean).join(", ")];
    } },
    { key: "pvp", name: "PvP kills", weight: 10, par: 25, rule: "Honorable kills.", of: (u) => {
      const n = gained(u, STAT.honor);
      return [n, plural(n, "kill")];
    } },
    { key: "help", name: "Helping out", weight: 10, par: 15, rule: "Interrupts, dispels and resurrections on runs.", of: (u) => {
      const e = comp("guardian", u);
      return [e?.value ?? 0, e?.text ?? ""];
    } },
    { key: "alive", name: "Staying alive", weight: 10, par: 3, rule: "Full clears without dying.", of: (u) => {
      const e = comp("deathless", u);
      return [e?.value ?? 0, e?.text ?? ""];
    } },
    { key: "deeds", name: "Levels and achievements", weight: 10, par: 5, rule: "Each level counts 1. Achievements and Legacy Challenges count 2.", of: (u) => {
      const x = done(u);
      return [x.levels + 2 * x.deeds, [x.levels && plural(x.levels, "level"), x.deeds && plural(x.deeds, "achievement")].filter(Boolean).join(", ")];
    } },
    { key: "quests", name: "Quests", weight: 5, par: 20, rule: "Quests completed.", of: (u) => {
      const n = gained(u, STAT.quests);
      return [n, plural(n, "quest")];
    } },
    { key: "skills", name: "Professions", weight: 5, par: 30, rule: "Skill points gained.", of: (u) => {
      const n = comp("skills", u)?.value ?? 0;
      return [n, plural(n, "skill point")];
    } },
  ];

  const total = new Map(d.players.map((p) => [p.id, 0]));
  const parts = DEFS.map(({ key, name, weight, par, rule, of }): MvpPart => {
    const got = d.players.map((p) => ({ id: p.id, v: of(p.id) })).filter((x) => x.v[0] > 0);
    const full = Math.max(par, ...got.map((x) => x.v[0]));
    const scores: MvpPart["scores"] = {};
    for (const { id, v } of got) {
      const points = (weight * v[0]) / full;
      scores[id] = { points, text: v[1] };
      total.set(id, total.get(id)! + points);
    }
    return { key, name, weight, rule, scores };
  });
  const table = [...total]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([player, n]) => ({
      player,
      points: Math.round(n),
      // What earned the most, among parts nobody did better at
      best: parts
        .filter((p) => p.scores[player] && Object.values(p.scores).every((s) => s.points <= p.scores[player].points))
        .sort((a, b) => b.scores[player].points - a.scores[player].points)
        .slice(0, 3)
        .map((p) => p.name),
    }));
  const top = table[0]?.points ?? 0;
  // With nobody else around there's nothing to be the most valuable of
  const who = table.length > 1 && top >= ENOUGH ? table.filter((x) => x.points === top).map((x) => x.player) : [];
  return { who, points: top, table, parts };
}
