// Server only. Everyone's raid rankings from Warcraft Logs Forever, for the
// Performance > Raids board (2026-12-10, "replicate the warcraftlogs page
// ... filters, each raid with the breakdown of top 10 dps, tanks, healers,
// each boss with rankings etc. for all raids").
//
// Per boss, Warcraft Logs gives the top 100 of a metric (a page), filtered
// by class and spec. Asking by region or ruleset returns nothing for
// Forever (tested 2026-12-10), so those filters work on the top 100 here.
// One cached request per boss (and class filter) asks for:
//   DPS: damage, everyone, minus tank and healer specs
//   Healers: healing, healer specs only
//   Tanks: damage of each tank spec (Warcraft Logs ranks Classic tanks by
//   damage), merged
// That's 5 rankings per boss, ~9 of the 1000 API points an hour per 5,
// so the cache is an hour.
//
// All Stars like Warcraft Logs': per boss, the best of a spec scores 120
// and everyone else of that spec 120 x their amount / the best; a player's
// total is their bosses added up. Worked out from the top 100s, so a spec
// whose best player isn't in a boss's top 100 is scored against the best
// that is.

import { stableCache } from "./stableCache";
import { BOARDS_MOST, checkRest, keptCache, noteAnswer, noteSpent, storedCache, withSpent } from "./wclLast";
import { inBatches } from "./inBatches";
import { RAID_ZONES, WCL_API, WCL_TOKEN, WCL_URL } from "./warcraftLogs";
import { userAccess, userGql } from "./wclUser";

// Forever's own API host (see lib/warcraftLogs)
const API = WCL_API;
const TOKEN = WCL_TOKEN;
// Rankings spend Warcraft Logs' database points, which ran out at ~300
// spent in an hour (twice, 2026-12-10), so answers are kept 3 hours
const TTL = 3 * 3600;
export const ALL_STAR_MAX = 120;

export type Role = "dps" | "healers" | "tanks";

export const TANK_SPECS: [string, string][] = [
  ["Warrior", "Protection"],
  ["Paladin", "Protection"],
  ["Druid", "Guardian"],
];
export const HEALER_SPECS: [string, string][] = [
  ["Druid", "Restoration"],
  ["Priest", "Holy"],
  ["Priest", "Discipline"],
  ["Paladin", "Holy"],
  ["Shaman", "Restoration"],
];
const isSpec = (list: [string, string][], cls: string, spec: string) => list.some(([c, s]) => c === cls && s === spec);
export function roleOf(cls: string, spec: string): Role {
  if (isSpec(TANK_SPECS, cls, spec)) return "tanks";
  if (isSpec(HEALER_SPECS, cls, spec)) return "healers";
  return "dps";
}

export const WCL_CLASSES = ["Druid", "Hunter", "Mage", "Paladin", "Priest", "Rogue", "Shaman", "Warlock", "Warrior"];

export type Ranking = {
  rank: number; // within this list, after filters
  name: string;
  cls: string;
  spec: string;
  amount: number;
  duration: number; // ms
  startTime: number; // ms epoch
  reportCode: string;
  fightId: number;
  guild: string | null;
  server: string; // ruleset (PvP, Normal, ...)
  region: string;
  gear?: GearItem[]; // with combatant info only (bossRankings)
};
export type GearItem = { slot: number; id: number; name: string; quality: string; icon: string | null; itemLevel: number | null };

export type BossBoard = { id: number; name: string; dps: Ranking[]; healers: Ranking[]; tanks: Ranking[] };
// best: the boss they scored most on (their gear and kill come from there)
export type AllStar = { name: string; cls: string; spec: string; server: string; region: string; points: number; bosses: number; best: number; bestPoints: number };
export type RaidBoard = {
  zoneId: number;
  zone: string;
  bosses: BossBoard[];
  allStars: Record<Role, AllStar[]>;
  rulesets: string[];
  regions: string[];
};

let token: { value: string; until: number } | null = null;
async function getToken(): Promise<string | null> {
  const id = process.env.WCL_CLIENT_ID;
  const secret = process.env.WCL_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (token && token.until > Date.now()) return token.value;
  try {
    const res = await fetch(TOKEN, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) return null;
    token = { value: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000 };
    return token.value;
  } catch {
    return null;
  }
}

// Throws on any failure, so a failed answer is never cached. Rankings
// spend Warcraft Logs' "database points", which run out (seen live
// 2026-12-10: "no database points remaining" inside a 200 response); the
// caches below then keep serving the last good answer.
// Once they've run out, nothing is asked for 5 minutes (lib/wclLast).
async function gql<T>(query: string, most?: number): Promise<T> {
  checkRest(most);
  const t = await getToken();
  if (!t) throw new Error("Warcraft Logs: no token");
  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: withSpent(query) }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  noteAnswer(res.status);
  if (!res.ok) throw new Error(`Warcraft Logs: HTTP ${res.status}`);
  const j = (await res.json()) as { data?: T; errors?: { message: string }[] };
  noteAnswer(res.status, j.errors);
  noteSpent(j.data);
  if (j.errors?.length || !j.data) throw new Error(`Warcraft Logs: ${j.errors?.[0]?.message ?? "no data"}`);
  return j.data;
}

// Cached per call (one boss at a time: Next won't cache an answer over
// 2 MB, and a whole raid's rankings are bigger, so they were fetched again
// on every page view)
const cached = <A extends (string | number | null)[], R>(name: string, fn: (...a: A) => Promise<R>, ttl = TTL) =>
  stableCache(`wcl-raids-${name}`, fn, ttl);
// The same, falling back to the last good answer (`same`: see keptCache)
const kept = <A extends (string | number | null)[], R>(name: string, same: number, fn: (...a: A) => Promise<R>, ttl = TTL) => {
  const ask = keptCache(`wcl-raids-${name}`, same, fn, ttl);
  return async (...a: A) => (await ask(...a)).v;
};
async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    // A member who hasn't connected Warcraft Logs is no fault
    if (!/not connected/i.test(String(e))) console.error(String(e));
    return null;
  }
}

type RawRanking = {
  name: string;
  class: string;
  spec: string;
  amount: number;
  duration: number;
  startTime: number;
  report?: { code: string; fightID: number };
  guild?: { name: string } | null;
  server?: { name: string; region: string };
  gear?: { id: number; name: string; quality?: string; icon?: string; itemLevel?: string | number }[];
};
type RawPage = { rankings?: RawRanking[] } | null;

function read(r: RawRanking): Omit<Ranking, "rank"> {
  return {
    name: r.name,
    cls: r.class,
    spec: r.spec,
    amount: r.amount,
    duration: r.duration,
    startTime: r.startTime,
    reportCode: r.report?.code ?? "",
    fightId: r.report?.fightID ?? 0,
    guild: r.guild?.name ?? null,
    server: r.server?.name ?? "",
    region: r.server?.region ?? "",
    ...(r.gear
      ? {
          gear: r.gear
            .map((g, slot) => ({
              slot,
              id: g.id,
              name: g.name,
              quality: g.quality ?? "common",
              icon: g.icon ? g.icon.replace(/\.jpg$/, "") : null,
              itemLevel: g.itemLevel != null ? Number(g.itemLevel) || null : null,
            }))
            .filter((g) => g.id > 0),
        }
      : {}),
  };
}
const ranked = (list: Omit<Ranking, "rank">[]): Ranking[] =>
  list.sort((a, b) => b.amount - a.amount).map((r, i) => ({ ...r, rank: i + 1 }));

const quote = (s: string) => JSON.stringify(s);

// Encounters in a raid (cached a day)
const encounters = kept(
  "encounters",
  1,
  async (zoneId: number): Promise<{ id: number; name: string }[]> => {
    const d = await gql<{ worldData: { zone: { encounters: { id: number; name: string }[] } | null } }>(
      `{ worldData { zone(id: ${zoneId}) { encounters { id name } } } }`
    );
    return d.worldData.zone?.encounters ?? [];
  },
  86400
);

type Lists = { dps: Omit<Ranking, "rank">[]; healers: Omit<Ranking, "rank">[]; tanks: Omit<Ranking, "rank">[] };

// One boss's three lists (5 rankings, ~9 points), cached a day: all 23
// bosses cost most of an hour's points, which left none for our own parses.
// When they can't be asked for, the last lists are shown.
const bossLists = kept("boss", 2, async (encounterId: number, cls: string | null): Promise<Lists> => {
  const clsArg = cls ? `, className: ${quote(cls)}` : "";
  const tanks = TANK_SPECS.filter(([c]) => !cls || c === cls);
  const parts = [`d: characterRankings(metric: dps${clsArg})`, `h: characterRankings(metric: hps${clsArg})`];
  tanks.forEach(([c, s], i) => parts.push(`t${i}: characterRankings(metric: dps, className: ${quote(c)}, specName: ${quote(s)})`));
  const d = await gql<{ worldData: { encounter: Record<string, RawPage> | null } }>(
    `{ worldData { encounter(id: ${encounterId}) { ${parts.join(" ")} } } }`,
    BOARDS_MOST
  );
  const raw = d.worldData.encounter ?? {};
  const page = (k: string) => (raw[k]?.rankings ?? []).map(read);
  return {
    dps: page("d").filter((r) => roleOf(r.cls, r.spec) === "dps"),
    healers: page("h").filter((r) => roleOf(r.cls, r.spec) === "healers"),
    tanks: tanks.flatMap((_, i) => page(`t${i}`)),
  };
}, 24 * 3600);

// Every boss of a raid, unfiltered by region/ruleset (see raidBoard). A
// boss that can't be had shows empty; null when none can.
async function rawBoard(zoneId: number, cls: string | null): Promise<BossBoard[] | null> {
  const enc = await safe(encounters(zoneId));
  if (!enc?.length) return null;
  // Two at a time: asked all at once, none of them saw what the others spent
  const lists = await inBatches(enc, 2, (e) => safe(bossLists(e.id, cls)));
  if (lists.every((l) => !l)) return null;
  return enc.map((e, i) => ({
    id: e.id,
    name: e.name,
    dps: ranked(lists[i]?.dps ?? []),
    healers: ranked(lists[i]?.healers ?? []),
    tanks: ranked(lists[i]?.tanks ?? []),
  }));
}

function allStars(bosses: BossBoard[], role: Role): AllStar[] {
  const out = new Map<string, AllStar>();
  for (const b of bosses) {
    const list = b[role];
    const best = new Map<string, number>(); // spec -> best amount
    for (const r of list) {
      const k = `${r.cls}/${r.spec}`;
      best.set(k, Math.max(best.get(k) ?? 0, r.amount));
    }
    const seen = new Set<string>();
    for (const r of list) {
      const key = `${r.name}|${r.region}|${r.server}`;
      if (seen.has(key)) continue; // a player's best kill on this boss only
      seen.add(key);
      const top = best.get(`${r.cls}/${r.spec}`) ?? 0;
      if (!top) continue;
      const a = out.get(key) ?? { name: r.name, cls: r.cls, spec: r.spec, server: r.server, region: r.region, points: 0, bosses: 0, best: b.id, bestPoints: 0 };
      const pts = (ALL_STAR_MAX * r.amount) / top;
      a.points += pts;
      if (pts > a.bestPoints) {
        a.bestPoints = pts;
        a.best = b.id;
      }
      a.bosses += 1;
      out.set(key, a);
    }
  }
  return [...out.values()].sort((a, b) => b.points - a.points);
}

export type RaidFilters = { cls?: string | null; region?: string | null; ruleset?: string | null };

// A raid's board: each boss's lists and the All Stars, with the filters
// applied. Null when Warcraft Logs isn't set up or can't be reached.
export async function raidBoard(zoneId: number, f: RaidFilters = {}): Promise<RaidBoard | null> {
  const zone = RAID_ZONES.find((z) => z.id === zoneId) ?? RAID_ZONES[0];
  const cls = f.cls && WCL_CLASSES.includes(f.cls) ? f.cls : null;
  // Class, region and ruleset all filter the top 100s, so every filter
  // shares one cached set of requests
  const raw = await rawBoard(zone.id, null);
  if (!raw) return null;
  const rulesets = new Set<string>();
  const regions = new Set<string>();
  for (const b of raw) for (const r of [...b.dps, ...b.healers, ...b.tanks]) {
    if (r.server) rulesets.add(r.server);
    if (r.region) regions.add(r.region);
  }
  const keep = (r: Ranking) => (!cls || r.cls === cls) && (!f.region || r.region === f.region) && (!f.ruleset || r.server === f.ruleset);
  const bosses = raw.map((b) => ({
    ...b,
    dps: ranked(b.dps.filter(keep)),
    healers: ranked(b.healers.filter(keep)),
    tanks: ranked(b.tanks.filter(keep)),
  }));
  return {
    zoneId: zone.id,
    zone: zone.name,
    bosses,
    allStars: { dps: allStars(bosses, "dps"), healers: allStars(bosses, "healers"), tanks: allStars(bosses, "tanks") },
    rulesets: [...rulesets].sort(),
    regions: [...regions].sort(),
  };
}

// One boss's full top 100 for a role, with each player's gear (one cached
// request; gear makes it too big to ask for every boss at once).
const bossDetail = cached(
  "detail",
  async (encounterId: number, role: string, cls: string | null): Promise<{ name: string; list: Omit<Ranking, "rank">[] }> => {
    const clsArg = cls ? `, className: ${quote(cls)}` : "";
    const ci = ", includeCombatantInfo: true";
    const parts =
      role === "tanks"
        ? TANK_SPECS.filter(([c]) => !cls || c === cls).map(([c, s], i) => `t${i}: characterRankings(metric: dps, className: ${quote(c)}, specName: ${quote(s)}${ci})`)
        : [`r: characterRankings(metric: ${role === "healers" ? "hps" : "dps"}${clsArg}${ci})`];
    const d = await gql<{ worldData: { encounter: ({ name: string } & Record<string, RawPage>) | null } }>(
      `{ worldData { encounter(id: ${encounterId}) { name ${parts.join(" ")} } } }`
    );
    const e = d.worldData.encounter;
    if (!e) throw new Error(`Warcraft Logs: no encounter ${encounterId}`);
    return { name: e.name, list: parts.flatMap((_, i) => (e[role === "tanks" ? `t${i}` : "r"]?.rankings ?? []).map(read)) };
  }
);

export async function bossRankings(encounterId: number, role: Role, f: RaidFilters = {}): Promise<{ name: string; list: Ranking[] } | null> {
  const cls = f.cls && WCL_CLASSES.includes(f.cls) ? f.cls : null;
  const d = await safe(bossDetail(encounterId, role, null));
  if (!d) return null;
  const keep = (r: Omit<Ranking, "rank">) =>
    roleOf(r.cls, r.spec) === role && (!cls || r.cls === cls) && (!f.region || r.region === f.region) && (!f.ruleset || r.server === f.ruleset);
  return { name: d.name, list: ranked(d.list.filter(keep)) };
}

// One player's best kill on a boss with their gear, for the name
// dropdowns (/api/raids/player). From the boss's cached top 100.
export async function playerKill(
  encounterId: number,
  role: Role,
  who: { name: string; server: string; region: string }
): Promise<(Ranking & { boss: string }) | null> {
  const d = await safe(bossDetail(encounterId, role, null));
  if (!d) return null;
  const list = ranked(d.list.filter((r) => roleOf(r.cls, r.spec) === role));
  const r = list.find((x) => x.name === who.name && x.server === who.server && x.region === who.region);
  return r ? { ...r, boss: d.name } : null;
}

// Spec icons (Wowhead's icon CDN), class icon when unknown
const SPEC_ICONS: Record<string, string> = {
  "Warrior/Arms": "ability_warrior_savageblow",
  "Warrior/Fury": "ability_warrior_innerrage",
  "Warrior/Protection": "ability_warrior_defensivestance",
  "Paladin/Holy": "spell_holy_holybolt",
  "Paladin/Protection": "spell_holy_devotionaura",
  "Paladin/Retribution": "spell_holy_auraoflight",
  "Hunter/Beast Mastery": "ability_hunter_beasttaming",
  "Hunter/Marksmanship": "ability_marksmanship",
  "Hunter/Survival": "ability_hunter_swiftstrike",
  "Rogue/Assassination": "ability_rogue_eviscerate",
  "Rogue/Combat": "ability_backstab",
  "Rogue/Outlaw": "ability_backstab",
  "Rogue/Subtlety": "ability_stealth",
  "Priest/Discipline": "spell_holy_powerwordshield",
  "Priest/Holy": "spell_holy_guardianspirit",
  "Priest/Shadow": "spell_shadow_shadowwordpain",
  "Shaman/Elemental": "spell_nature_lightning",
  "Shaman/Enhancement": "spell_nature_lightningshield",
  "Shaman/Restoration": "spell_nature_magicimmunity",
  "Mage/Arcane": "spell_holy_magicalsentry",
  "Mage/Fire": "spell_fire_firebolt02",
  "Mage/Frost": "spell_frost_frostbolt02",
  "Warlock/Affliction": "spell_shadow_deathcoil",
  "Warlock/Demonology": "spell_shadow_metamorphosis",
  "Warlock/Destruction": "spell_shadow_rainoffire",
  "Druid/Balance": "spell_nature_starfall",
  "Druid/Feral": "ability_druid_catform",
  "Druid/Guardian": "ability_racial_bearform",
  "Druid/Restoration": "spell_nature_healingtouch",
};
export function specIcon(cls: string, spec: string): string | null {
  return SPEC_ICONS[`${cls}/${spec}`] ?? null;
}

// ---------------------------------------------------------------------
// Parses for our own raid runs (2026-12-11, "the parses here should be
// the wow forever logs and not our own"): when the same kill is on
// Warcraft Logs Forever, each player's real parse for that fight. The
// report is found, in order, from:
//   1. a report link pasted on the run (instance_runs.wcl_report)
//   2. reports by group members who connected Warcraft Logs (signed in,
//      lib/wclUser.ts - private reports too), then accounts linked by a
//      pasted report (profiles.wcl_user_id), which only lists some
//   3. public reports the run's group members show up in
// Kills found nowhere get a "vs top" score instead (runVsTop), never a
// made-up parse.

export type WclParse = {
  player: string;
  className: string;
  spec: string;
  metric: "dps" | "hps";
  amount: number; // per second on this boss
  percent: number; // Warcraft Logs' rank percent, 0..100
  pool: number; // parses behind it
};
export type WclKillParses = { index: number; boss: string; url: string; parses: WclParse[] };

// `via`: the site user whose Warcraft Logs sign-in can read the report
type ReportKill = { code: string; fightId: number; enc?: number; name: string; start: number; via?: string };
type RawReport = { code: string; startTime: number; fights: { id: number; encounterID: number; name: string; startTime: number }[] };
const killsOf = (rep: RawReport): ReportKill[] =>
  rep.fights.map((f) => ({ code: rep.code, fightId: f.id, enc: f.encounterID, name: f.name, start: rep.startTime + f.startTime }));
const REPORT_FIELDS = "code startTime fights(killType: Kills) { id encounterID name startTime }";

// A report's code from a link (or the bare code)
export function reportCode(input: string): string | null {
  const s = input.trim();
  const m = s.match(/reports\/([A-Za-z0-9]{16})/) ?? s.match(/^([A-Za-z0-9]{16})$/);
  return m ? m[1] : null;
}

// One report: who uploaded it and its kills, cached a day
export const reportInfo = cached(
  "report-2",
  async (code: string): Promise<{ owner: { id: number; name: string } | null; kills: ReportKill[] } | null> => {
    const d = await gql<{ reportData: { report: (RawReport & { owner: { id: number; name: string } | null }) | null } }>(
      `{ reportData { report(code: ${quote(code)}) { owner { id name } ${REPORT_FIELDS} } } }`
    );
    const rep = d.reportData.report;
    return rep ? { owner: rep.owner, kills: killsOf(rep) } : null;
  },
  86400
);

// Raid kills from the reports a run's group shows up in, in a window (ms)
// (2026-12-22: searching every raid's reports was refused as too big, and
// only ever saw the newest 50). `who` is "name|server" per member, joined
// by commas; a report has to list two of them.
const groupKills = storedCache(
  "wcl-raids-group-kills",
  async (who: string, fromMs: number, toMs: number): Promise<ReportKill[]> => {
    const parts = who.split(",").map((w, i) => {
      const [name, server] = w.split("|");
      return `c${i}: character(name: ${quote(name)}, serverSlug: ${quote(server)}, serverRegion: "us") { recentReports(limit: 40) { data { code startTime endTime } } }`;
    });
    type Recent = { recentReports: { data: { code: string; startTime: number; endTime: number }[] } | null } | null;
    const d = await gql<{ characterData: Record<string, Recent> }>(`{ characterData { ${parts.join(" ")} } }`);
    const seen = new Map<string, number>();
    for (const c of Object.values(d.characterData ?? {}))
      for (const r of c?.recentReports?.data ?? [])
        if (r.startTime <= toMs && r.endTime >= fromMs) seen.set(r.code, (seen.get(r.code) ?? 0) + 1);
    const codes = [...seen].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([code]) => code);
    if (!codes.length) return [];
    const reps = await gql<{ reportData: Record<string, RawReport | null> }>(
      `{ reportData { ${codes.map((c, i) => `r${i}: report(code: ${quote(c)}) { ${REPORT_FIELDS} }`).join(" ")} } }`
    );
    return Object.values(reps.reportData ?? {}).flatMap((r) => (r ? killsOf(r) : []));
  }
);

// Kills in reports a Warcraft Logs account uploaded, in a window (ms)
const userKills = cached("user-kills-2", async (userId: number, fromMs: number, toMs: number): Promise<ReportKill[]> => {
  const d = await gql<{ reportData: { reports: { data: RawReport[] } | null } }>(
    `{ reportData { reports(userID: ${userId}, startTime: ${fromMs}, endTime: ${toMs}, limit: 25) { data { ${REPORT_FIELDS} } } } }`
  );
  return (d.reportData.reports?.data ?? []).flatMap(killsOf);
});

// Kills in reports by a group member who connected Warcraft Logs, read
// with their own sign-in (so private reports count). Throws when they
// aren't connected, so that isn't cached.
const signedInKills = cached("signed-in-kills-2", async (siteUserId: string, fromMs: number, toMs: number): Promise<ReportKill[]> => {
  const acc = await userAccess(siteUserId);
  if (!acc) throw new Error("Warcraft Logs: not connected");
  const d = await userGql<{ reportData: { reports: { data: RawReport[] } | null } }>(
    acc.token,
    `{ reportData { reports(userID: ${acc.wclUserId}, startTime: ${fromMs}, endTime: ${toMs}, limit: 25) { data { ${REPORT_FIELDS} } } } }`
  );
  return (d.reportData.reports?.data ?? []).flatMap(killsOf).map((k) => ({ ...k, via: siteUserId }));
});

type RawFightRank = { name: string; class: string; spec: string; amount: number; rankPercent: number; totalParses: number };
// One fight's parses (~2 points each)
const fightParses = storedCache(
  "wcl-raids-fight",
  async (code: string, fightId: number): Promise<{ healers: RawFightRank[]; other: RawFightRank[] }> => {
    const d = await gql<{ reportData: { report: { rankings: { data?: { roles?: Record<string, { characters?: RawFightRank[] }> }[] } } | null } }>(
      `{ reportData { report(code: ${quote(code)}) { rankings(fightIDs: [${fightId}]) } } }`
    );
    const roles = d.reportData.report?.rankings?.data?.[0]?.roles;
    // A fresh report isn't scored for a few minutes: not an answer to keep
    if (!roles) throw new Error("Warcraft Logs: fight not ranked yet");
    return {
      healers: roles.healers?.characters ?? [],
      other: [...(roles.tanks?.characters ?? []), ...(roles.dps?.characters ?? [])],
    };
  }
);

// The same with a member's sign-in, for their private reports
const fightParsesAs = cached(
  "fight-as",
  async (siteUserId: string, code: string, fightId: number): Promise<{ healers: RawFightRank[]; other: RawFightRank[] }> => {
    const acc = await userAccess(siteUserId);
    if (!acc) throw new Error("Warcraft Logs: not connected");
    const d = await userGql<{ reportData: { report: { rankings: { data?: { roles?: Record<string, { characters?: RawFightRank[] }> }[] } } | null } }>(
      acc.token,
      `{ reportData { report(code: ${quote(code)}) { rankings(fightIDs: [${fightId}]) } } }`
    );
    const roles = d.reportData.report?.rankings?.data?.[0]?.roles;
    // A fresh report isn't scored for a few minutes: not an answer to keep
    if (!roles) throw new Error("Warcraft Logs: fight not ranked yet");
    return {
      healers: roles.healers?.characters ?? [],
      other: [...(roles.tanks?.characters ?? []), ...(roles.dps?.characters ?? [])],
    };
  },
  86400
);

export const nameKey = (n: string) => n.toLowerCase().replace(/[^a-z]/g, "");

type RunForParses = {
  instance: string;
  data: {
    bosses?: { id?: number; name: string; kill: boolean; start: number; duration: number }[];
    group?: { name: string; rawName?: string; damage: number; healing: number }[];
  };
};
const runKills = (run: RunForParses) =>
  (run.data.bosses ?? []).map((b, index) => ({ ...b, index })).filter((b) => b.kill && b.start && b.duration >= 5);

// Each killed boss of a run (by its index in the run) found on Warcraft
// Logs, with everyone's parse there
export async function runWclParses(
  run: RunForParses,
  opts: { report?: string | null; wclUserIds?: number[]; memberIds?: string[]; onFail?: (e: unknown) => void } = {}
): Promise<WclKillParses[]> {
  // onFail: told when Warcraft Logs couldn't answer (its allowance is used
  // up), which isn't the same as not having the raid. A member who hasn't
  // connected Warcraft Logs is no failure.
  const ask = <T,>(p: Promise<T>) =>
    safe(
      p.catch((e) => {
        if (!/not connected/i.test(String(e))) opts.onFail?.(e);
        throw e;
      })
    );
  const kills = runKills(run);
  if (!kills.length) return [];
  // Window rounded to the hour, so every view of the run shares one answer
  const hour = 3600_000;
  const last = kills[kills.length - 1];
  const from = Math.floor((kills[0].start * 1000 - hour) / hour) * hour;
  const to = Math.ceil((last.start * 1000 + last.duration * 1000 + hour) / hour) * hour;
  const candidates: ReportKill[] = [];
  if (opts.report) candidates.push(...((await ask(reportInfo(opts.report)))?.kills ?? []));
  const signedIn = await Promise.all([...new Set(opts.memberIds ?? [])].slice(0, 10).map((id) => ask(signedInKills(id, from, to))));
  candidates.push(...signedIn.flatMap((k) => k ?? []));
  for (const id of [...new Set(opts.wclUserIds ?? [])].slice(0, 10)) candidates.push(...((await ask(userKills(id, from, to))) ?? []));
  // Same boss, pulled within two minutes of ours. By encounter id first:
  // the game's names differ on some ("Sylvestris and Stormwraith" here is
  // "Sylvestris Dusksong" there)
  const same = (f: ReportKill, b: (typeof kills)[number]) =>
    ((!!b.id && f.enc === b.id) || nameKey(f.name) === nameKey(b.name)) && Math.abs(f.start - b.start * 1000) < 120_000;
  // The group's reports only when nothing better covers every kill. Asked
  // again every 15 minutes for the first six hours, hourly for two days,
  // then once a day, once a week, and once a month for old raids.
  const age = Date.now() - to;
  if (!kills.every((b) => candidates.some((f) => same(f, b)))) {
    const who = [...(run.data.group ?? [])]
      .filter((p) => /^[^\s,|]+ [^,|]+$/.test(p.name ?? ""))
      .sort((a, b) => b.damage + b.healing - (a.damage + a.healing))
      .slice(0, 5)
      .map((p) => `${p.name}|${/-pve-/i.test(p.rawName ?? "") ? "pve" : "pvp"}`);
    const every = age < 6 * hour ? hour / 4 : age < 48 * hour ? hour : age < 7 * 24 * hour ? 24 * hour : age < 30 * 24 * hour ? 7 * 24 * hour : 30 * 24 * hour;
    if (who.length > 1) candidates.push(...((await ask(groupKills(every, who.join(","), from, to))) ?? []));
  }

  // A kill's percentiles settle, so an old one is hardly ever asked for again
  const goodFor = (age < 14 * 24 * hour ? 3 : 30) * 24 * hour;
  const out: WclKillParses[] = [];
  for (const b of kills) {
    const fight = candidates
      .filter((f) => same(f, b))
      .sort((x, y) => Math.abs(x.start - b.start * 1000) - Math.abs(y.start - b.start * 1000))[0];
    if (!fight) continue;
    const ranks = (await ask(fightParses(goodFor, fight.code, fight.fightId))) ?? (fight.via ? await ask(fightParsesAs(fight.via, fight.code, fight.fightId)) : null);
    if (!ranks) continue;
    const parses: WclParse[] = [
      ...ranks.other.map((r) => ({ r, metric: "dps" as const })),
      ...ranks.healers.map((r) => ({ r, metric: "hps" as const })),
    ]
      .filter(({ r }) => r.name && Number.isFinite(r.rankPercent))
      .map(({ r, metric }) => ({
        player: r.name,
        className: r.class,
        spec: r.spec,
        metric,
        amount: r.amount,
        percent: Math.floor(r.rankPercent), // as Warcraft Logs shows it
        pool: r.totalParses,
      }));
    out.push({ index: b.index, boss: b.name, url: `${WCL_URL}/reports/${fight.code}#fight=${fight.fightId}`, parses });
  }
  return out;
}

// "vs top" for kills Warcraft Logs doesn't have: a player's DPS (HPS for
// healers) as a share of the best of their spec on that boss among
// Warcraft Logs Forever's top 100 (the Raids board's own lists, already
// cached). Not a parse, and labelled so.
export type VsTop = { percent: number; best: number; label: string; metric: "dps" | "hps" };
export async function runVsTop(
  run: RunForParses & { data: { bosses?: { players: { name: string; damage: number; healing: number }[] }[] } },
  infoOf: (name: string) => { cls: string | null; spec: string | null; healer: boolean } | null
): Promise<Map<string, VsTop>> {
  const out = new Map<string, VsTop>();
  const kills = runKills(run);
  if (!kills.length) return out;
  const zones = (await Promise.all(RAID_ZONES.map((z) => safe(encounters(z.id))))).flatMap((e) => e ?? []);
  for (const b of kills) {
    const enc = zones.find((e) => nameKey(e.name) === nameKey(b.name));
    if (!enc) continue;
    const lists = await safe(bossLists(enc.id, null));
    if (!lists) continue;
    const players = (run.data.bosses?.[b.index]?.players ?? []) as { name: string; damage: number; healing: number }[];
    for (const p of players) {
      const info = infoOf(p.name);
      if (!info?.cls) continue;
      const healer = info.healer;
      const list = healer ? lists.healers : [...lists.dps, ...lists.tanks];
      const wclSpec = info.spec ? info.spec.replace(/\s+/g, "") : null;
      const same = list.filter((r) => r.cls === info.cls && (!wclSpec || r.spec.replace(/\s+/g, "") === wclSpec));
      if (!same.length) continue;
      const best = Math.max(...same.map((r) => r.amount));
      const amount = (healer ? p.healing : p.damage) / b.duration;
      if (best <= 0 || amount <= 0) continue;
      out.set(`${b.index}:${nameKey(p.name)}`, {
        percent: Math.min(100, Math.round((amount / best) * 100)),
        best,
        label: `${info.spec ? `${info.spec} ` : ""}${info.cls}`,
        metric: healer ? "hps" : "dps",
      });
    }
  }
  return out;
}

// One player's every ranked kill of each boss in a raid zone (2026-12-22,
// the Performance page's personal bests and historical percentiles). Each
// kill comes with its percentile on the day, today's, and its report, for
// about 1 point per boss. `slot` is only part of the cache key: how fresh
// the answer has to be.
export type RankedKill = { at: number; percent: number; today: number | null; pool: number | null; amount: number; seconds: number; spec: string | null; url: string | null; code: string | null };
export type BossHistory = { id: number; name: string; kills: number; best: number | null; median: number | null; ranks: RankedKill[] };
type RawHistory = {
  totalKills?: number;
  medianPerformance?: number | null;
  ranks?: {
    rankPercent?: number | null;
    historicalPercent?: number | null;
    todayPercent?: number | null;
    historicalTotalParses?: number | null;
    amount?: number;
    duration?: number;
    startTime?: number;
    spec?: string | null;
    report?: { code?: string | null; fightID?: number } | null;
  }[];
} | null;

const charHistory = keptCache(
  "wcl-raids-char-history",
  4,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (name: string, slug: string, metric: string, zoneId: number, slot: number): Promise<{ id: number; bosses: BossHistory[] } | null> => {
    const list = await encounters(zoneId);
    if (!list.length) throw new Error("Warcraft Logs: no bosses for this raid");
    const d = await gql<{ characterData: { c: ({ id: number } & Record<string, RawHistory>) | null } }>(
      `{ characterData { c: character(name: ${quote(name)}, serverSlug: ${quote(slug)}, serverRegion: "us") { id ${list
        .map((e) => `e${e.id}: encounterRankings(encounterID: ${e.id}, metric: ${metric})`)
        .join(" ")} } } }`
    );
    const c = d.characterData?.c;
    if (!c) return null;
    return {
      id: c.id,
      bosses: list.map((e) => {
        const r = c[`e${e.id}`] as RawHistory;
        const ranks = (r?.ranks ?? [])
          .filter((k) => Number.isFinite(k.historicalPercent ?? k.rankPercent) && k.startTime)
          .map((k) => ({
            at: k.startTime!,
            percent: (k.historicalPercent ?? k.rankPercent)!,
            today: k.todayPercent ?? null,
            pool: k.historicalTotalParses ?? null,
            amount: k.amount ?? 0,
            seconds: (k.duration ?? 0) / 1000,
            spec: k.spec ?? null,
            url: k.report?.code ? `${WCL_URL}/reports/${k.report.code}#fight=${k.report.fightID}` : null,
            code: k.report?.code ?? null,
          }))
          .sort((a, b) => b.at - a.at);
        return {
          id: e.id,
          name: e.name,
          kills: r?.totalKills ?? 0,
          best: ranks.length ? Math.max(...ranks.map((k) => k.percent)) : null,
          median: r?.medianPerformance ?? null,
          ranks,
        };
      }),
    };
  },
  86400
);

// Never older than `minutes`, unless Warcraft Logs can't answer: then the
// last answer it gave, marked `stale`. Throws when there is none.
export async function characterHistory(name: string, slug: "pvp" | "pve", metric: "dps" | "hps", zoneId: number, minutes: number) {
  const slot = Math.floor(Date.now() / (minutes * 60_000)) * minutes;
  const { v, stale } = await charHistory(name, slug, metric, zoneId, slot);
  return v && { ...v, stale };
}
