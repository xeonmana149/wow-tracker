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
  // Rolls from addons before 1.9.28 whose roller wasn't recorded (see repairRolls)
  unnamed?: { n: number; pick: "need" | "greed" | "de" }[];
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
  // Set when read (ownParts): the runs this one visit covered, when more
  // than one. Its gold, XP and reputation are for all of them.
  runs?: number;
};
// l = their level (addon 1.9.28+)
export type AddonRole = { n: string; f: string; r: "TANK" | "HEALER" | "DAMAGER"; l?: number };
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
                .map((e) => ({
                  n: str(e.n, 60),
                  f: str(e.f, 100),
                  r: str(e.r, 10) as AddonRole["r"],
                  ...(num(e.l) > 0 && num(e.l) <= 100 ? { l: Math.round(num(e.l)) } : {}),
                }))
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
      // addonAt tells lib/runCache its copy of this run is out of date
      .update({ data: { ...run.data, addon, addonAt: Date.now() } })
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

// Addons before 1.9.28 read this client's roll messages one place off: each
// starts with a loot history link ("|HlootHistory:38311681|h[Loot]|h: Itchi
// won: [item]"), whose number took the first slot (2026-12-04). What they
// stored is still readable:
//   "X selected Greed for [item]"  -> item = X, picks = { historyId: "greed" }
//   "You selected Greed for [item]"-> item = historyId, picks = { me: "greed" }
//   "X won [item]"                 -> item = X, winner = historyId
//   "Greed Roll - 94 for [item]"   -> item = "94", rolls = { itemName: historyId } (roller lost)
// The history id ties them together. The roller of each number is lost, so
// the winner is given the top number of the winning kind and the others are
// listed without names.
const isNum = (s: string) => /^\d{5,}$/.test(s);
function isBroken(rolls: AddonRoll[]) {
  return rolls.some((r) => isNum(r.item) || Object.keys(r.picks).some(isNum) || (r.winner !== undefined && isNum(r.winner)));
}
export function repairRolls(rolls: AddonRoll[], got: AddonGot[] = []): AddonRoll[] {
  if (!isBroken(rolls)) return rolls;
  type Rec = { t: number; rolledAt?: number; item: string | null; picks: AddonRoll["picks"]; winner?: string; numbers: { n: number; pick: "need" | "greed" | "de" }[] };
  const recs = new Map<string, Rec>();
  const rec = (h: string, t: number) => {
    let r = recs.get(h);
    if (!r) recs.set(h, (r = { t, item: null, picks: {}, numbers: [] }));
    r.t = Math.min(r.t, t);
    return r;
  };
  const real = new Map<string, { id: number | null; q: number | null }>(); // item name -> id, quality
  for (const r of rolls) {
    if (r.id) real.set(r.item, { id: r.id, q: r.q });
    if (/^\d{1,3}$/.test(r.item)) {
      // A roll number: { itemName: historyId }
      const n = Number(r.item);
      for (const [itemName, h] of Object.entries(r.rolls)) {
        const e = rec(String(h), r.t);
        e.item = itemName;
        e.rolledAt = Math.min(e.rolledAt ?? r.t, r.t);
        const pick = r.picks[itemName];
        if (pick && pick !== "pass") e.numbers.push({ n, pick });
      }
    } else if (isNum(r.item)) {
      // My own pick: item is the history id
      const e = rec(r.item, r.t);
      for (const [who, pick] of Object.entries(r.picks)) e.picks[who] = pick;
    } else if (Object.keys(r.picks).some(isNum) || (r.winner && isNum(r.winner))) {
      // A player's picks and win: item is the player
      for (const [h, pick] of Object.entries(r.picks)) if (isNum(h)) rec(h, r.t).picks[r.item] = pick;
      if (r.winner && isNum(r.winner)) rec(r.winner, r.t).winner = r.item;
    }
  }
  for (const g of got) if (g.id && !real.has(g.item)) real.set(g.item, { id: g.id, q: g.q });
  // Item names were cut at a hyphen ("Big" for Big-Belly Belt) where the
  // addon took them for player names
  const fullName = (n: string) => (real.has(n) ? n : [...real.keys()].find((k) => k.startsWith(n + "-")) ?? n);
  const out: AddonRoll[] = [];
  for (const [, e] of recs) {
    if (!e.item) continue;
    const item = fullName(e.item);
    const info = real.get(item);
    const numbers = [...e.numbers].sort((a, b) => b.n - a.n);
    const rollsOut: Record<string, number> = {};
    if (e.winner) {
      const kind = e.picks[e.winner];
      const top = numbers.find((x) => x.pick === kind) ?? numbers.find((x) => x.pick === "need") ?? numbers[0];
      if (top) {
        rollsOut[e.winner] = top.n;
        numbers.splice(numbers.indexOf(top), 1);
      }
    }
    out.push({
      t: e.rolledAt ?? e.t,
      item,
      id: info?.id ?? null,
      q: info?.q ?? null,
      picks: e.picks,
      rolls: rollsOut,
      ...(e.winner ? { winner: e.winner } : {}),
      ...(!e.winner && Object.values(e.picks).length && Object.values(e.picks).every((p) => p === "pass") ? { allPassed: true } : {}),
      ...(numbers.length ? { unnamed: numbers } : {}),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Everything the group's addons saw in one run, merged: the same loot
// window or roll seen by two people counts once
export function mergeSessions(addon: Record<string, AddonSession> | undefined) {
  const sessions = Object.entries(addon ?? {});
  const drops = new Map<string, AddonDrop>();
  const rolls = new Map<string, AddonRoll>();
  const got = new Map<string, AddonGot>();
  for (const [me, s] of sessions) {
    // The addon calls its own player "You" or by first name only
    const first = me.split(/[\s-]/)[0];
    const who = (n: string) => (n === "You" || n === first ? me : n);
    const keys = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [who(k), v]));
    for (const d of s.drops) drops.set(`${d.item}|${d.src}|${Math.round(d.t / 120)}`, d);
    for (const raw of repairRolls(s.rolls, s.got)) {
      const r = { ...raw, picks: keys(raw.picks), rolls: keys(raw.rolls), ...(raw.winner ? { winner: who(raw.winner) } : {}) };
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
              unnamed: was.unnamed ?? r.unnamed,
            }
          : r
      );
    }
    for (const g0 of s.got) {
      const g = { ...g0, who: who(g0.who) };
      got.set(`${g.who}|${g.item}|${Math.round(g.t / 60)}`, g);
    }
  }
  const by = (a: { t: number }, b: { t: number }) => a.t - b.t;
  return {
    players: sessions.map(([name, s]) => ({
      name,
      money: s.money,
      xp: s.xp,
      rep: s.rep,
      quests: s.quests,
      runs: s.runs ?? 1,
      durabilityLost:
        s.durability.start && s.durability.now ? Math.max(0, s.durability.start - s.durability.now) : null,
    })),
    drops: [...drops.values()].sort(by),
    rolls: [...rolls.values()].sort(by),
    got: [...got.values()].sort(by),
  };
}

type LoggedRun = { id: string; started_at: string; ended_at: string; data: { addon?: Record<string, AddonSession> }; alsoLoggedBy: { started_at: string; ended_at: string; data: { addon?: Record<string, AddonSession> } }[] };

// Every run's addon records with only its own loot. One visit can cover
// several runs in a row and is attached to all of them, so a drop goes to the
// run it's closest to. Safe to do twice.
export function ownParts(runs: LoggedRun[]): Map<string, Record<string, AddonSession>> {
  const all = runs.map((r) => {
    const logs = [r, ...r.alsoLoggedBy];
    return {
      id: r.id,
      from: Math.min(...logs.map((l) => Date.parse(l.started_at) / 1000)),
      to: Math.max(...logs.map((l) => Date.parse(l.ended_at) / 1000)),
      addon: Object.assign({}, ...logs.map((l) => l.data.addon ?? {})) as Record<string, AddonSession>,
    };
  });
  const key = (who: string, s: AddonSession) => `${who}|${s.start}`;
  const sharing = new Map<string, typeof all>();
  for (const r of all) for (const [who, s] of Object.entries(r.addon)) sharing.set(key(who, s), [...(sharing.get(key(who, s)) ?? []), r]);
  const away = (r: (typeof all)[number], t: number) => Math.max(0, r.from - t, t - r.to);
  return new Map(
    all.map((r) => {
      const mine = Object.entries(r.addon).map(([who, s]) => {
        const others = sharing.get(key(who, s))!;
        const here = (x: { t: number }) => others.reduce((a, b) => (away(b, x.t) < away(a, x.t) ? b : a)) === r;
        return [
          who,
          others.length > 1
            ? { ...s, runs: others.length, drops: s.drops.filter(here), rolls: s.rolls.filter(here), got: s.got.filter(here), quests: s.quests.filter((q) => !q.t || here(q)) }
            : s,
        ];
      });
      return [r.id, Object.fromEntries(mine)];
    })
  );
}

// Every run's loot, each piece once
export function lootByRun(runs: LoggedRun[]): Map<string, ReturnType<typeof mergeSessions>> {
  return new Map([...ownParts(runs)].map(([id, addon]) => [id, mergeSessions(addon)]));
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
