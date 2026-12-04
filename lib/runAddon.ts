import type { SupabaseClient } from "@supabase/supabase-js";

// What the addon saw during a dungeon or raid visit (addon 1.9.25,
// RunLog.lua, 2026-12-03): loot windows, rolls with everyone's pick and
// number, who received what, gold, XP, reputation, quests and durability.
// The combat log the tray uploads has the fights but none of this, so each
// session is laid over the matching run as run.data.addon[characterName].
//
// Sessions reach the site with the addon's sync, which can come before or
// after the tray uploads the run, so both ends try: the sync attaches to
// runs already stored and keeps the sessions on the character
// (characters.loot_stats.runLog); a newly stored run picks up its group's
// kept sessions.

export type AddonDrop = { t: number; item: string; id: number | null; q: number; src: string | null; npc: number | null; boss?: boolean };
export type AddonRoll = {
  t: number;
  item: string;
  id: number | null;
  q: number | null;
  picks: Record<string, "need" | "greed" | "de" | "pass">;
  rolls: Record<string, number>;
  winner?: string;
  allPassed?: boolean;
};
export type AddonGot = { t: number; who: string; item: string; id: number | null; q: number; count?: number };
export type AddonSession = {
  instance: string;
  start: number;
  last: number;
  ended?: number;
  money: number;
  xp: number;
  rep: Record<string, number>;
  quests: { id: number | null; name: string | null; t: number }[];
  durability: { start?: number; now?: number };
  kills: { name: string; t: number; kill: boolean }[];
  drops: AddonDrop[];
  rolls: AddonRoll[];
  got: AddonGot[];
  // From addon 1.9.27: the role each group member picked in game.
  // n = the name the game gives (first name only), f = name-realm.
  roles?: AddonRole[];
};
export type AddonRole = { n: string; f: string; r: "TANK" | "HEALER" | "DAMAGER" };
const ROLE_NAMES = new Set(["TANK", "HEALER", "DAMAGER"]);

const MAX_SESSIONS = 20;
const LIST = 150;
// A session and a run match when they overlap, give or take this
const SLACK = 10 * 60;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v as Record<string, unknown>[]) : v && typeof v === "object" ? (Object.values(v) as Record<string, unknown>[]) : [];
const PICKS = new Set(["need", "greed", "de", "pass"]);

// Lua arrays can arrive as objects ({"1": ..., "2": ...}); both are read
export function cleanSessions(raw: unknown): AddonSession[] {
  return list(raw)
    .slice(-MAX_SESSIONS)
    .map((s): AddonSession | null => {
      if (!s || typeof s !== "object" || typeof s.instance !== "string" || !num(s.start)) return null;
      const rep: Record<string, number> = {};
      if (s.rep && typeof s.rep === "object") {
        for (const [k, v] of Object.entries(s.rep as Record<string, unknown>).slice(0, 30)) if (num(v)) rep[str(k, 60)] = num(v);
      }
      const dur = (s.durability ?? {}) as Record<string, unknown>;
      return {
        instance: str(s.instance),
        start: num(s.start),
        last: num(s.last) || num(s.start),
        ...(num(s.ended) ? { ended: num(s.ended) } : {}),
        money: Math.max(0, num(s.money)),
        xp: Math.max(0, num(s.xp)),
        rep,
        quests: list(s.quests)
          .slice(0, 50)
          .map((q) => ({ id: num(q.id) || null, name: str(q.name) || null, t: num(q.t) })),
        durability: { ...(num(dur.start) ? { start: num(dur.start) } : {}), ...(num(dur.now) ? { now: num(dur.now) } : {}) },
        kills: list(s.kills)
          .slice(0, 60)
          .map((k) => ({ name: str(k.name), t: num(k.t), kill: k.kill === true })),
        drops: list(s.drops)
          .slice(0, LIST)
          .map((d) => ({
            t: num(d.t),
            item: str(d.item),
            id: num(d.id) || null,
            q: num(d.q),
            src: str(d.src) || null,
            npc: num(d.npc) || null,
            ...(d.boss === true ? { boss: true } : {}),
          }))
          .filter((d) => d.item),
        rolls: list(s.rolls)
          .slice(0, LIST)
          .map((r) => {
            const picks: AddonRoll["picks"] = {};
            for (const [k, v] of Object.entries((r.picks ?? {}) as Record<string, unknown>).slice(0, 40)) {
              if (typeof v === "string" && PICKS.has(v)) picks[str(k, 60)] = v as AddonRoll["picks"][string];
            }
            const rolls: Record<string, number> = {};
            for (const [k, v] of Object.entries((r.rolls ?? {}) as Record<string, unknown>).slice(0, 40)) {
              if (num(v)) rolls[str(k, 60)] = num(v);
            }
            return {
              t: num(r.t),
              item: str(r.item),
              id: num(r.id) || null,
              q: num(r.q) || null,
              picks,
              rolls,
              ...(typeof r.winner === "string" ? { winner: str(r.winner, 60) } : {}),
              ...(r.allPassed === true ? { allPassed: true } : {}),
            };
          })
          .filter((r) => r.item),
        got: list(s.got)
          .slice(0, LIST)
          .map((g) => ({
            t: num(g.t),
            who: str(g.who, 60),
            item: str(g.item),
            id: num(g.id) || null,
            q: num(g.q),
            ...(num(g.count) > 1 ? { count: num(g.count) } : {}),
          }))
          .filter((g) => g.item && g.who),
        ...(Array.isArray(s.roles) || (s.roles && typeof s.roles === "object")
          ? {
              roles: list(s.roles)
                .slice(0, 40)
                .map((e) => ({ n: str(e.n, 60), f: str(e.f, 100), r: str(e.r, 10) as AddonRole["r"] }))
                .filter((e) => e.n && ROLE_NAMES.has(e.r)),
            }
          : {}),
      };
    })
    .filter((s): s is AddonSession => !!s);
}

type RunLite = { id: string; character_id: string; instance: string; started_at: string; ended_at: string; data: Record<string, unknown> };

function overlaps(s: AddonSession, run: RunLite) {
  if (s.instance !== run.instance) return false;
  const a = new Date(run.started_at).getTime() / 1000;
  const b = new Date(run.ended_at).getTime() / 1000;
  const end = s.ended ?? s.last;
  return s.start <= b + SLACK && end >= a - SLACK;
}

function inGroup(run: RunLite, name: string) {
  const group = (run.data?.group ?? []) as { name?: string }[];
  const me = name.toLowerCase();
  return group.some((p) => p.name?.toLowerCase() === me);
}

// Lays one character's sessions over the runs they were in. Returns how
// many runs changed.
export async function attachSessions(
  admin: SupabaseClient,
  characterId: string,
  name: string,
  sessions: AddonSession[]
): Promise<number> {
  if (!sessions.length) return 0;
  const earliest = Math.min(...sessions.map((s) => s.start)) - SLACK;
  const { data } = await admin
    .from("instance_runs")
    .select("id, character_id, instance, started_at, ended_at, data")
    .in("instance", [...new Set(sessions.map((s) => s.instance))])
    .gte("ended_at", new Date(earliest * 1000).toISOString())
    .limit(200);
  let changed = 0;
  for (const run of (data ?? []) as RunLite[]) {
    if (run.character_id !== characterId && !inGroup(run, name)) continue;
    const s = sessions.find((x) => overlaps(x, run));
    if (!s) continue;
    const addon = { ...((run.data.addon ?? {}) as Record<string, AddonSession>) };
    if (JSON.stringify(addon[name]) === JSON.stringify(s)) continue;
    addon[name] = s;
    const { error } = await admin
      .from("instance_runs")
      .update({ data: { ...run.data, addon } })
      .eq("id", run.id);
    if (!error) changed++;
  }
  return changed;
}

// For a run just stored: every tracked group member's kept sessions
export async function attachGroupSessions(admin: SupabaseClient, groupNames: string[]) {
  const names = groupNames.filter(Boolean).slice(0, 40);
  if (!names.length) return;
  const { data } = await admin.from("characters").select("id, name, loot_stats").in("name", names);
  for (const c of data ?? []) {
    const sessions = cleanSessions((c.loot_stats as { runLog?: unknown } | null)?.runLog);
    if (sessions.length) await attachSessions(admin, c.id as string, String(c.name), sessions);
  }
}

// Everything the group's addons saw in one run, merged: the same loot
// window or roll seen by two people counts once
export function mergeSessions(addon: Record<string, AddonSession> | undefined) {
  const sessions = Object.entries(addon ?? {});
  const drops = new Map<string, AddonDrop>();
  const rolls = new Map<string, AddonRoll>();
  const got = new Map<string, AddonGot>();
  for (const [, s] of sessions) {
    for (const d of s.drops) drops.set(`${d.item}|${d.src}|${Math.round(d.t / 120)}`, d);
    for (const r of s.rolls) {
      const k = `${r.item}|${Math.round(r.t / 300)}`;
      const was = rolls.get(k);
      rolls.set(
        k,
        was
          ? {
              ...was,
              picks: { ...was.picks, ...r.picks },
              rolls: { ...was.rolls, ...r.rolls },
              winner: was.winner ?? r.winner,
              allPassed: was.allPassed || r.allPassed,
            }
          : r
      );
    }
    for (const g of s.got) got.set(`${g.who}|${g.item}|${Math.round(g.t / 60)}`, g);
  }
  const by = (a: { t: number }, b: { t: number }) => a.t - b.t;
  return {
    players: sessions.map(([name, s]) => ({
      name,
      money: s.money,
      xp: s.xp,
      rep: s.rep,
      quests: s.quests,
      durabilityLost:
        s.durability.start && s.durability.now ? Math.max(0, s.durability.start - s.durability.now) : null,
    })),
    drops: [...drops.values()].sort(by),
    rolls: [...rolls.values()].sort(by),
    got: [...got.values()].sort(by),
  };
}

// How often each item drops from each boss, across runs at one place: the
// kills of that boss in runs where someone's addon was watching, and how
// many of those had the item in a loot window from it
export function dropChances(
  runs: { data: { bosses?: { name: string; kill: boolean }[]; addon?: Record<string, AddonSession> } }[]
): Map<string, { kills: number; items: Map<string, { item: string; id: number | null; q: number; n: number }> }> {
  const out = new Map<string, { kills: number; items: Map<string, { item: string; id: number | null; q: number; n: number }> }>();
  for (const r of runs) {
    if (!r.data.addon || !Object.keys(r.data.addon).length) continue;
    const merged = mergeSessions(r.data.addon);
    const killed = new Set((r.data.bosses ?? []).filter((b) => b.kill).map((b) => b.name));
    for (const boss of killed) {
      const e = out.get(boss) ?? { kills: 0, items: new Map() };
      e.kills++;
      const seen = new Set<string>();
      for (const d of merged.drops) {
        if (d.src !== boss || seen.has(d.item)) continue;
        seen.add(d.item);
        const it = e.items.get(d.item) ?? { item: d.item, id: d.id, q: d.q, n: 0 };
        it.n++;
        e.items.set(d.item, it);
      }
      out.set(boss, e);
    }
  }
  return out;
}
