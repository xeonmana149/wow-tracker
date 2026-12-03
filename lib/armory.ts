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
