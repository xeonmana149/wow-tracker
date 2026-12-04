// Blizzard's Forever armory (2026-12-03, "now that we have this page we can
// use this info for our website ... show the character model and even add
// collections"). Blizzard's public API doesn't serve Forever profiles yet
// (profile-forever-us returns 404), but every armory page carries its data
// as one JSON block, `var characterProfileInitialState = {...}`. We read
// that, cached for a few hours so a busy page costs Blizzard one request.
//
// This is not an official API: if Blizzard changes the page, these return
// null and the site just leaves the armory parts out.
//
// Server only.

import { inflateSync } from "node:zlib";

const ARMORY = "https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character";
const REVALIDATE_SECONDS = 3 * 60 * 60;

type Named = { name: string };
type Url = { url: string };

export type ArmoryCharacter = {
  name: string;
  surname?: string;
  level: number;
  race?: Named;
  class?: Named;
  faction?: Named;
  guild?: Named;
  ruleset?: Named;
  render?: { background?: Url; foreground?: Url; foregroundSd?: Url; staticFallback?: Url };
  specs?: { name: string; spentPoints: number; active: boolean; icon?: Url }[];
  lastUpdatedTimestamp?: { iso8601: string };
  // The title worn, "Sergeant {name}" (lib/titles.ts)
  title?: string;
  pvp?: { rank?: { value?: number }; honorableKills?: { value?: number } };
};

export type ArmoryMount = { id: number; name: string; quality?: Named; render?: Url; collected: boolean };
export type ArmoryPet = {
  id: number;
  name: string;
  quality?: Named;
  icon?: Url;
  render?: Url;
  collected: boolean;
  family?: Named;
  level?: number;
};

// "Xeon Mana" -> "xeon-mana"; accented names stay accented ("ña-muerta")
export function armorySlug(name: string): string {
  return encodeURIComponent(name.trim().toLowerCase().replace(/\s+/g, "-"));
}

export function armoryUrl(name: string, part = ""): string {
  return `${ARMORY}/${armorySlug(name)}${part ? `/${part}` : ""}`;
}

async function readState(name: string, part: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(armoryUrl(name, part), {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WoWForeverTracker)" },
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(10_000),
    });
    // A character Blizzard doesn't know comes back as a 500 page
    if (!res.ok) return null;
    const html = await res.text();
    const marker = "var characterProfileInitialState = ";
    const start = html.indexOf(marker);
    if (start < 0) return null;
    const end = html.indexOf("</script>", start);
    const json = html.slice(start + marker.length, end).trim().replace(/;$/, "");
    const state = JSON.parse(json);
    return state && typeof state === "object" ? state : null;
  } catch {
    return null;
  }
}

// The same name can exist on more than one ruleset; only trust an armory
// character whose ruleset matches ours (when both are known)
function sameRuleset(c: ArmoryCharacter, ruleset: string | null | undefined) {
  if (!ruleset || !c.ruleset?.name) return true;
  // Ours is "PVP"/"PVE"; the armory says "PvP" (and may name PvE something else)
  return /pvp/i.test(c.ruleset.name) === /pvp/i.test(ruleset);
}

export async function getArmoryCharacter(name: string, ruleset?: string | null): Promise<ArmoryCharacter | null> {
  const state = await readState(name, "");
  const c = state?.character as ArmoryCharacter | undefined;
  if (!c || typeof c.level !== "number" || !sameRuleset(c, ruleset)) return null;
  return c;
}

export type ArmoryCollections = {
  character: ArmoryCharacter;
  mounts: ArmoryMount[];
  pets: ArmoryPet[];
};

export async function getArmoryCollections(name: string, ruleset?: string | null): Promise<ArmoryCollections | null> {
  const [m, p] = await Promise.all([readState(name, "collections/mounts"), readState(name, "collections/pets")]);
  const character = (m?.character ?? p?.character) as ArmoryCharacter | undefined;
  if (!character || !sameRuleset(character, ruleset)) return null;
  const mounts = ((m?.mounts as { mounts?: ArmoryMount[] } | undefined)?.mounts ?? []).filter((x) => x && x.name);
  const pets = ((p?.pets as { pets?: ArmoryPet[] } | undefined)?.pets ?? []).filter((x) => x && x.name);
  if (!mounts.length && !pets.length) return null;
  return { character, mounts, pets };
}

export function renderUrl(c: ArmoryCharacter | null): string | null {
  return c?.render?.foreground?.url ?? null;
}

export function sinceText(iso: string | undefined): string | null {
  if (!iso) return null;
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins)) return null;
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} hours ago`;
  return `${Math.round(mins / 1440)} days ago`;
}

// ---- Gear the addon doesn't export (Shirt, Tabard) -------------------------

type ArmoryGearPiece = {
  id: number;
  name: string;
  quality?: { type?: string };
  media?: { content?: { assets?: { key: string; value: string }[] } };
};

const QUALITY_HEX: Record<string, string> = {
  POOR: "9d9d9d",
  COMMON: "ffffff",
  UNCOMMON: "1eff00",
  RARE: "0070dd",
  EPIC: "a335ee",
  LEGENDARY: "ff8000",
};

// In the shape the gear card's slots take (equipped_gear rows)
export type ArmorySlotItem = {
  slot: string;
  item_name: string;
  item_link: null;
  item_id: number;
  item_quality: string | null;
  item_icon: string | null;
  tooltip: string[];
};

export function armoryExtraSlots(c: ArmoryCharacter | null): ArmorySlotItem[] {
  const gear = (c as { gear?: Record<string, ArmoryGearPiece> } | null)?.gear;
  if (!gear) return [];
  const out: ArmorySlotItem[] = [];
  for (const [key, slot] of [["shirt", "Shirt"], ["tabard", "Tabard"]] as const) {
    const g = gear[key];
    if (!g?.name) continue;
    out.push({
      slot,
      item_name: g.name,
      item_link: null,
      item_id: g.id,
      item_quality: QUALITY_HEX[g.quality?.type ?? ""] ?? null,
      item_icon: g.media?.content?.assets?.find((a) => a.key === "icon")?.value ?? null,
      tooltip: [g.name, slot, "From the Forever armory"],
    });
  }
  return out;
}

// ---- Where the character is in their render --------------------------------
// The render is a 1600x1200 transparent PNG with the character somewhere in
// the middle, and some poses are much wider than others (a paladin holding
// a sword out). This finds the box around everything drawn, sword and all,
// so the gear card can fit exactly that box: as big as it can be, nothing
// cut off. Reads the PNG by hand (8-bit RGBA, the only kind Blizzard serves
// here); anything else returns null and the card uses a fixed crop.

export type RenderBox = { x: number; y: number; w: number; h: number };
const boxCache = new Map<string, RenderBox | null>();

export async function renderBox(url: string | null): Promise<RenderBox | null> {
  if (!url) return null;
  if (boxCache.has(url)) return boxCache.get(url) ?? null;
  let box: RenderBox | null = null;
  try {
    const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(10_000) });
    if (res.ok) box = alphaBox(Buffer.from(await res.arrayBuffer()));
  } catch {
    box = null;
  }
  boxCache.set(url, box);
  return box;
}

function alphaBox(png: Buffer): RenderBox | null {
  if (png.readUInt32BE(0) !== 0x89504e47) return null;
  let pos = 8;
  let width = 0, height = 0;
  const idat: Buffer[] = [];
  while (pos + 8 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString("ascii", pos + 4, pos + 8);
    const data = png.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      // 8-bit, RGBA, not interlaced
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) return null;
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!width || !height || !idat.length) return null;
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    const off = y * (stride + 1);
    const filter = raw[off];
    for (let i = 0; i < stride; i++) {
      const v = raw[off + 1 + i];
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let p: number;
      switch (filter) {
        case 1: p = a; break;
        case 2: p = b; break;
        case 3: p = (a + b) >> 1; break;
        case 4: {
          const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
          p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          break;
        }
        default: p = 0;
      }
      cur[i] = (v + p) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      if (cur[x * bpp + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
    [prev, cur] = [cur, prev];
  }
  if (x1 < 0) return null;
  // A little room around them
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  const x = Math.max(0, x0 - pad), y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(width, x1 + pad) - x, h: Math.min(height, y1 + pad) - y };
}

// ---- Reputation and PvP tabs -------------------------------------------------

type ArmoryRepNode = {
  name: string;
  reputations?: ArmoryRepNode[];
  standingType?: { enum?: string };
  standing?: string;
  value?: number;
  maxValue?: number;
};

export type ArmoryReputation = { group: string; name: string; standing: number; label: string; value: number; max: number };

const STANDING_NUMBER: Record<string, number> = {
  HATED: 1, HOSTILE: 2, UNFRIENDLY: 3, NEUTRAL: 4, FRIENDLY: 5, HONORED: 6, REVERED: 7, EXALTED: 8,
};

// Flattened, with the armory's group ("Horde", "Steamwheedle Cartel") kept
export async function getArmoryReputations(name: string, ruleset?: string | null): Promise<ArmoryReputation[] | null> {
  const state = await readState(name, "reputation");
  const c = state?.character as ArmoryCharacter | undefined;
  if (!c || !sameRuleset(c, ruleset)) return null;
  const root = (state?.reputations as { reputations?: ArmoryRepNode[] } | undefined)?.reputations ?? [];
  const out: ArmoryReputation[] = [];
  const walk = (nodes: ArmoryRepNode[], group: string) => {
    for (const n of nodes) {
      if (Array.isArray(n.reputations)) walk(n.reputations, n.name);
      else if (n.name) {
        const standing = STANDING_NUMBER[n.standingType?.enum ?? ""] ?? 0;
        out.push({ group, name: n.name, standing, label: n.standing ?? "", value: n.value ?? 0, max: n.maxValue ?? 0 });
      }
    }
  };
  walk(root, "Other");
  return out;
}

export type ArmoryPvp = {
  honorableKills: number | null;
  rank: number | null;
  // Arena and battleground brackets that have games played
  ratings: { bracket: string; rating: number; won: number; lost: number }[];
};

const BRACKET_NAMES: Record<string, string> = {
  "2v2": "2v2 arena",
  "3v3": "3v3 arena",
  battlegrounds: "Rated battlegrounds",
  shuffle: "Solo shuffle",
  blitz: "Battleground blitz",
};

export async function getArmoryPvp(name: string, ruleset?: string | null): Promise<ArmoryPvp | null> {
  const state = await readState(name, "pvp");
  const c = state?.character as ArmoryCharacter | undefined;
  if (!c || !sameRuleset(c, ruleset)) return null;
  const pvp = state?.pvp as
    | {
        honorableKills?: { value?: number };
        rank?: { value?: number };
        ratings?: Record<string, { rating?: number; winCount?: number; lossCount?: number; total?: number }>;
      }
    | undefined;
  if (!pvp) return null;
  const ratings = Object.entries(pvp.ratings ?? {})
    .filter(([, r]) => (r.total ?? 0) > 0)
    .map(([k, r]) => ({ bracket: BRACKET_NAMES[k] ?? k, rating: r.rating ?? 0, won: r.winCount ?? 0, lost: r.lossCount ?? 0 }));
  return {
    honorableKills: typeof pvp.honorableKills?.value === "number" ? pvp.honorableKills.value : null,
    rank: typeof pvp.rank?.value === "number" ? pvp.rank.value : null,
    ratings,
  };
}
