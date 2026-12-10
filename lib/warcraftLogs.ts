// Server only (reads WCL_CLIENT_ID / WCL_CLIENT_SECRET). Raid rankings from
// Warcraft Logs Forever (2026-12-03, "I want to use this one for all the
// parse and info ... leave parses out of dungeons and only keep it to
// raids"), for the Performance pages.
//
// Forever is on the main API (www.warcraftlogs.com/api/v2; there is no
// forever. API host). Its ranked zones are the raids; the "Dungeons" zone
// lists every dungeon but has no character rankings. Rankings only exist
// for kills someone uploaded, and on 2026-12-03 no Forever raid had any yet.
//
// Looking a Forever character up by name and server returns nothing (their
// names have spaces and the servers are rulesets), but by id works. So ids
// come from the characters ranked in recent raid reports, which is everyone
// who can have a ranking.

export const WCL_URL = "https://forever.warcraftlogs.com";
const API = "https://www.warcraftlogs.com/api/v2/client";
const TOKEN = "https://www.warcraftlogs.com/oauth/token";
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

async function gql<T>(query: string): Promise<T | null> {
  const t = await getToken();
  if (!t) return null;
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      next: { revalidate: TTL },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: T };
    return j.data ?? null;
  } catch {
    return null;
  }
}

export function wclConfigured() {
  return !!process.env.WCL_CLIENT_ID && !!process.env.WCL_CLIENT_SECRET;
}

// Lower-cased name -> Warcraft Logs character id, from the ranked players
// in the latest reports of each raid
async function rankedIds(): Promise<Map<string, number> | null> {
  const fields = RAID_ZONES.flatMap(zoneIds)
    .map((id) => `z${id}: reports(zoneID: ${id}, limit: 100) { data { rankedCharacters { id name } } }`)
    .join(" ");
  const data = await gql<{ reportData: Record<string, { data: { rankedCharacters: { id: number; name: string }[] | null }[] }> }>(
    `{ reportData { ${fields} } }`
  );
  if (!data) return null;
  const out = new Map<string, number>();
  for (const z of Object.values(data.reportData ?? {})) {
    for (const r of z?.data ?? []) for (const c of r.rankedCharacters ?? []) out.set(c.name.toLowerCase(), c.id);
  }
  return out;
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

const alias = (i: number) => `c${i}`;
const zoneFields = (metric: string) =>
  RAID_ZONES.flatMap(zoneIds).map((id) => `z${id}: zoneRankings(zoneID: ${id}, metric: ${metric})`).join(" ");

// Raid rankings for many characters. Returns a map by lower-cased name;
// characters with no ranked raid kill on Warcraft Logs are left out. Null
// when the API isn't set up or can't be reached.
export async function wclRankings(
  chars: { name: string }[],
  metric: "dps" | "hps" = "dps"
): Promise<Map<string, WclCharacter> | null> {
  const ids = await rankedIds();
  if (!ids) return null;
  const found = chars.map((c) => ({ name: c.name, id: ids.get(c.name.toLowerCase()) })).filter((c) => c.id).slice(0, 40);
  const out = new Map<string, WclCharacter>();
  if (!found.length) return out;
  const parts = found.map((c, i) => `${alias(i)}: character(id: ${c.id}) { id name ${zoneFields(metric)} }`);
  const data = await gql<{ characterData: Record<string, ({ id: number; name: string } & Record<string, RawRanks>) | null> }>(
    `{ characterData { ${parts.join(" ")} } }`
  );
  if (!data) return null;
  found.forEach((c, i) => {
    const raw = data.characterData?.[alias(i)];
    if (!raw) return;
    out.set(c.name.toLowerCase(), {
      id: raw.id,
      name: raw.name,
      url: `${WCL_URL}/character/id/${raw.id}`,
      // the copy of the raid with this character's kills (the most, if both)
      zones: RAID_ZONES.map((z) =>
        zoneIds(z)
          .map((id) => readZone(z.id, z.name, metric, raw[`z${id}`]))
          .reduce((a, b) => (b.kills > a.kills ? b : a))
      ),
    });
  });
  return out;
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
