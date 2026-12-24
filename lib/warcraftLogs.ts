import { checkRest, keptCache, noteAnswer, noteSpent, withSpent } from "./wclLast";

// Server only (reads WCL_CLIENT_ID / WCL_CLIENT_SECRET). Raid rankings from
// Warcraft Logs Forever (2026-12-03, "I want to use this one for all the
// parse and info ... leave parses out of dungeons and only keep it to
// raids"), for the Performance pages.
//
// Forever's data is on its own host (forever.warcraftlogs.com/api/v2). The
// main www. API still lists Forever reports but with no ranked players and
// can't find Forever characters (2026-12-18, a Barrow Deeps parse that
// Warcraft Logs showed never reached the site). Its ranked zones are the raids; the "Dungeons" zone
// lists every dungeon but has no character rankings. Rankings only exist
// for kills someone uploaded, and on 2026-12-03 no Forever raid had any yet.
//
// Characters are looked up by name and server: the server is the ruleset
// ("pvp" or "pve", region us), as in Warcraft Logs' own character links.

export const WCL_URL = "https://forever.warcraftlogs.com";
export const WCL_API = `${WCL_URL}/api/v2/client`;
export const WCL_TOKEN = `${WCL_URL}/oauth/token`;
const API = WCL_API;
const TOKEN = WCL_TOKEN;
// 3 hours: rankings spend Warcraft Logs database points (~300 an hour)
const TTL = 3 * 3600;

// By 2026-12-10, when the raids came out, Warcraft Logs listed each raid
// twice (3001-3003 and 3004-3006, same bosses, no reports in either yet).
// Both are asked; whichever has a character's kills is shown. `id` stays
// the one in links.
export const RAID_ZONES = [
  { id: 3001, name: "Onyxia", alt: [3004] },
  { id: 3002, name: "Hyjal Summit", alt: [3005] },
  { id: 3003, name: "Barrow Deeps", alt: [3006] },
] as const;
const zoneIds = (z: (typeof RAID_ZONES)[number]) => [z.id, ...z.alt];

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

// Throws when the answer can't be used, so a failed one is never cached:
// rankings spend Warcraft Logs' "database points", and when they run out
// every field comes back empty with "no database points remaining" (seen
// 2026-12-18 - the character page then showed 0 kills). A field-level error
// for one zone (Forever's spare raid ids now answer "Unable to load rankings
// data for this zone") doesn't spoil the rest.
async function gql<T>(query: string): Promise<T> {
  checkRest();
  const t = await getToken();
  if (!t) throw new Error("Warcraft Logs: no token");
  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: withSpent(query) }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  noteAnswer(res.status);
  if (!res.ok) throw new Error(`Warcraft Logs: HTTP ${res.status}`);
  const j = (await res.json()) as { data?: T; errors?: { message: string }[] };
  noteAnswer(res.status, j.errors);
  noteSpent(j.data);
  const fatal = (j.errors ?? []).find((e) => /points|rate|throttl|auth/i.test(e.message));
  if (fatal || !j.data) throw new Error(`Warcraft Logs: ${fatal?.message ?? j.errors?.[0]?.message ?? "no data"}`);
  return j.data;
}

export function wclConfigured() {
  return !!process.env.WCL_CLIENT_ID && !!process.env.WCL_CLIENT_SECRET;
}

export type WclBossRank = {
  encounterId: number;
  boss: string;
  rankPercent: number | null;
  medianPercent: number | null;
  bestAmount: number;
  totalKills: number;
  fastestKill: number; // ms
  allStars: number | null;
  spec: string | null;
};

export type WclZoneRanks = {
  zoneId: number;
  zone: string;
  metric: "dps" | "hps";
  best: number | null; // best performance average
  median: number | null;
  kills: number;
  allStars: { points: number; rank: number | null; spec: string | null } | null;
  bosses: WclBossRank[];
};

export type WclCharacter = { id: number; name: string; url: string; zones: WclZoneRanks[] };

type RawRanks = {
  bestPerformanceAverage?: number | null;
  medianPerformanceAverage?: number | null;
  metric?: string;
  allStars?: { points?: number; rank?: number; spec?: string }[];
  rankings?: {
    encounter?: { id: number; name: string };
    rankPercent?: number | null;
    medianPercent?: number | null;
    bestAmount?: number;
    totalKills?: number;
    fastestKill?: number;
    allStars?: { points?: number } | null;
    spec?: string | null;
  }[];
};

function readZone(zoneId: number, zone: string, metric: "dps" | "hps", r: RawRanks | null | undefined): WclZoneRanks {
  const bosses = (r?.rankings ?? [])
    .filter((b) => b.encounter)
    .map((b) => ({
      encounterId: b.encounter!.id,
      boss: b.encounter!.name,
      rankPercent: b.rankPercent ?? null,
      medianPercent: b.medianPercent ?? null,
      bestAmount: b.bestAmount ?? 0,
      totalKills: b.totalKills ?? 0,
      fastestKill: b.fastestKill ?? 0,
      allStars: b.allStars?.points ?? null,
      spec: b.spec ?? null,
    }));
  const star = (r?.allStars ?? []).sort((a, b) => (b.points ?? 0) - (a.points ?? 0))[0];
  return {
    zoneId,
    zone,
    metric,
    best: r?.bestPerformanceAverage ?? null,
    median: r?.medianPerformanceAverage ?? null,
    kills: bosses.reduce((n, b) => n + b.totalKills, 0),
    allStars: star ? { points: star.points ?? 0, rank: star.rank ?? null, spec: star.spec ?? null } : null,
    bosses,
  };
}

const zoneFields = (metric: string) =>
  RAID_ZONES.flatMap(zoneIds).map((id) => `z${id}: zoneRankings(zoneID: ${id}, metric: ${metric})`).join(" ");

// Warcraft Logs' server slug for a ruleset ("PVP" -> "pvp"); both when unknown
function serverSlugs(ruleset: string | null | undefined): string[] {
  const r = String(ruleset ?? "").toLowerCase();
  return r === "pvp" || r === "pve" ? [r] : ["pvp", "pve"];
}
const gqlString = (v: string) => JSON.stringify(v);

type RawChar = ({ id: number; name: string } & Record<string, RawRanks>) | null;

// One character on one server, cached (3 hours); a failed ask throws, so it
// isn't kept and the last good answer is served meanwhile
const charRanks = keptCache(
  "wcl-char-ranks",
  3,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `slot` is only part of the cache key
  async (name: string, slug: string, metric: string, slot: number): Promise<RawChar> => {
    const data = await gql<{ characterData: { c: RawChar } }>(
      `{ characterData { c: character(name: ${gqlString(name)}, serverSlug: "${slug}", serverRegion: "us") { id name ${zoneFields(metric)} } } }`
    );
    return data.characterData?.c ?? null;
  },
  TTL
);

// The answer from the current slot of `minutes`, so it's never older than
// that. (2026-12-22, Headshock's Hyjal kills showed as 0: a plain cache
// hands out the old answer once more after it runs out, however old.) When
// Warcraft Logs can't answer, the last answer it gave is used.
async function freshRanks(name: string, slug: string, metric: string, minutes: number): Promise<RawChar> {
  const slot = Math.floor(Date.now() / (minutes * 60_000)) * minutes;
  return (await charRanks(name, slug, metric, slot)).v;
}

// Raid rankings for many characters. Returns a map by lower-cased name;
// characters with no ranked raid kill on Warcraft Logs are left out. Null
// when the API isn't set up or nothing could be read.
export async function wclRankings(
  chars: { name: string; ruleset?: string | null }[],
  metric: "dps" | "hps" = "dps",
  // How old the numbers may be. A character costs 16 points and only ~300
  // an hour can go on rankings (2026-12-22; the API's own "1000 an hour"
  // doesn't show that limit), so a page of everyone asks far less often
  // than one character's page.
  minutes = 180
): Promise<Map<string, WclCharacter> | null> {
  const out = new Map<string, WclCharacter>();
  const asks = chars
    .slice(0, 60)
    .flatMap((c) => serverSlugs(c.ruleset).map((slug) => ({ name: c.name, slug })));
  if (!asks.length) return out;
  let failed = 0;
  const answers = await Promise.all(
    asks.map((a) =>
      freshRanks(a.name, a.slug, metric, minutes).catch((e) => {
        failed += 1;
        console.error(String(e));
        return null;
      })
    )
  );
  if (failed === asks.length) return null;
  asks.forEach((a, i) => {
    const raw = answers[i];
    if (!raw) return;
    const char: WclCharacter = {
      id: raw.id,
      name: raw.name,
      url: `${WCL_URL}/character/id/${raw.id}`,
      // the copy of the raid with this character's kills (the most, if both)
      zones: RAID_ZONES.map((z) =>
        zoneIds(z)
          .map((id) => readZone(z.id, z.name, metric, raw[`z${id}`]))
          .reduce((b, c) => (c.kills > b.kills ? c : b))
      ),
    };
    const key = a.name.toLowerCase();
    const kills = (w: WclCharacter) => w.zones.reduce((n, z) => n + z.kills, 0);
    const had = out.get(key);
    if (!had || kills(char) > kills(had)) out.set(key, char);
  });
  return out;
}

export type WclAllRaids = { best: number | null; median: number | null; kills: number; bosses: number };

// Every raid together (2026-12-22): the best parse on each boss, averaged
// over all the bosses with one. Each boss counts the same, so a one-boss
// raid doesn't weigh as much as a big one. Our own sum of Warcraft Logs'
// parses; it has no such number itself.
export function allRaids(w: WclCharacter | null | undefined): WclAllRaids | null {
  if (!w) return null;
  const avg = (v: (number | null)[]) => {
    const n = v.filter((x): x is number => x != null);
    return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
  };
  const bosses = w.zones.flatMap((z) => z.bosses).filter((b) => b.rankPercent != null);
  return {
    best: avg(bosses.map((b) => b.rankPercent)),
    median: avg(bosses.map((b) => b.medianPercent)),
    kills: w.zones.reduce((n, z) => n + z.kills, 0),
    bosses: bosses.length,
  };
}

// Warcraft Logs' colour for a percentile (grey .. orange, gold at 100)
export function wclColor(p: number | null | undefined) {
  if (p == null) return "#9d9d9d";
  if (p >= 100) return "#e5cc80";
  if (p >= 99) return "#e268a8";
  if (p >= 95) return "#ff8000";
  if (p >= 75) return "#a335ee";
  if (p >= 50) return "#0070ff";
  if (p >= 25) return "#1eff00";
  return "#666666";
}
