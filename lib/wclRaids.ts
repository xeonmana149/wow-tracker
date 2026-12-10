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

import { unstable_cache } from "next/cache";
import { RAID_ZONES } from "./warcraftLogs";

const API = "https://www.warcraftlogs.com/api/v2/client";
const TOKEN = "https://www.warcraftlogs.com/oauth/token";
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
async function gql<T>(query: string): Promise<T> {
  const t = await getToken();
  if (!t) throw new Error("Warcraft Logs: no token");
  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Warcraft Logs: HTTP ${res.status}`);
  const j = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (j.errors?.length || !j.data) throw new Error(`Warcraft Logs: ${j.errors?.[0]?.message ?? "no data"}`);
  return j.data;
}

// Cached per call (one boss at a time: Next won't cache an answer over
// 2 MB, and a whole raid's rankings are bigger, so they were fetched again
// on every page view)
const cached = <A extends (string | number | null)[], R>(name: string, fn: (...a: A) => Promise<R>, ttl = TTL) =>
  unstable_cache(fn, ["wcl-raids", name], { revalidate: ttl });
async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.error(String(e));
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
const encounters = cached(
  "encounters",
  async (zoneId: number): Promise<{ id: number; name: string }[]> => {
    const d = await gql<{ worldData: { zone: { encounters: { id: number; name: string }[] } | null } }>(
      `{ worldData { zone(id: ${zoneId}) { encounters { id name } } } }`
    );
    return d.worldData.zone?.encounters ?? [];
  },
  86400
);

type Lists = { dps: Omit<Ranking, "rank">[]; healers: Omit<Ranking, "rank">[]; tanks: Omit<Ranking, "rank">[] };

// One boss's three lists (5 rankings, ~9 points), cached an hour
const bossLists = cached("boss", async (encounterId: number, cls: string | null): Promise<Lists> => {
  const clsArg = cls ? `, className: ${quote(cls)}` : "";
  const tanks = TANK_SPECS.filter(([c]) => !cls || c === cls);
  const parts = [`d: characterRankings(metric: dps${clsArg})`, `h: characterRankings(metric: hps${clsArg})`];
  tanks.forEach(([c, s], i) => parts.push(`t${i}: characterRankings(metric: dps, className: ${quote(c)}, specName: ${quote(s)})`));
  const d = await gql<{ worldData: { encounter: Record<string, RawPage> | null } }>(
    `{ worldData { encounter(id: ${encounterId}) { ${parts.join(" ")} } } }`
  );
  const raw = d.worldData.encounter ?? {};
  const page = (k: string) => (raw[k]?.rankings ?? []).map(read);
  return {
    dps: page("d").filter((r) => roleOf(r.cls, r.spec) === "dps"),
    healers: page("h").filter((r) => roleOf(r.cls, r.spec) === "healers"),
    tanks: tanks.flatMap((_, i) => page(`t${i}`)),
  };
});

// Every boss of a raid, unfiltered by region/ruleset (see raidBoard). A
// boss that can't be had shows empty; null when none can.
async function rawBoard(zoneId: number, cls: string | null): Promise<BossBoard[] | null> {
  const enc = await safe(encounters(zoneId));
  if (!enc?.length) return null;
  const lists = await Promise.all(enc.map((e) => safe(bossLists(e.id, cls))));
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
