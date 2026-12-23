// Server-only. The top search box's dungeons, bosses and recipes
// (2026-12-24, from the site review), out of the encyclopedia's data.
import { encyclopedia, hrefOf } from "./encyclopedia";

export type PlaceHit = { kind: "Dungeon" | "Raid" | "Boss" | "Recipe"; name: string; sub: string | null; href: string };

// What people type for a place, by the encyclopedia's own key (which counts too)
const NICKNAMES: Record<string, string> = {
  barrow: "bd tbd barrow", hyjal: "hs hyjal", onyxia: "ony onyxias", deadmines: "dm vc", gnomeregan: "gnomer", maraudon: "mara",
  st: "sunken temple", stockade: "stocks stockades", strat: "strat live undead", scholo: "scholo", uldaman: "ulda", dme: "dm east", dmn: "dm north tribute",
  dmw: "dm west", smarm: "sm armory", smcath: "sm cathedral", smgy: "sm graveyard", smlib: "sm library", lbrs: "lbrs", ubrs: "ubrs", brd: "brd",
};

const plain = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// 0 the whole name, 1 its start, 2 the start of a word, 3 somewhere inside
function rank(name: string, q: string): number | null {
  const n = plain(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (` ${n}`.includes(` ${q}`)) return 2;
  return n.includes(q) ? 3 : null;
}

function best<T extends PlaceHit>(list: { hit: T; score: number }[], limit: number): T[] {
  return list
    .sort((a, b) => a.score - b.score || a.hit.name.length - b.hit.name.length || a.hit.name.localeCompare(b.hit.name))
    .slice(0, limit)
    .map((x) => x.hit);
}

export function searchPlaces(query: string, limit = 5): { dungeons: PlaceHit[]; bosses: PlaceHit[]; recipes: PlaceHit[] } {
  const q = plain(query);
  if (q.length < 2) return { dungeons: [], bosses: [], recipes: [] };
  const E = encyclopedia();
  const dungeons: { hit: PlaceHit; score: number }[] = [];
  const bosses = new Map<string, { hit: PlaceHit; score: number }>();
  for (const d of E.dungeons.values()) {
    const href = hrefOf({ kind: "dungeon", id: d.key, name: d.name });
    const nick = [d.key, ...(NICKNAMES[d.key] ?? "").split(" ")].some((k) => k && k.startsWith(q)) || (NICKNAMES[d.key] ?? "").startsWith(q);
    const score = rank(d.name, q) ?? (nick ? 1 : null);
    if (score != null) dungeons.push({ hit: { kind: d.raid ? "Raid" : "Dungeon", name: d.name, sub: d.level ? `Level ${d.level}` : null, href }, score });
    for (const b of d.bosses) {
      const s = rank(b.name, q);
      if (s == null) continue;
      const had = bosses.get(b.name);
      if (had) had.hit.sub = `${had.hit.sub}, ${d.name}`;
      else bosses.set(b.name, { hit: { kind: "Boss", name: b.name, sub: d.name, href: b.npc ? hrefOf(b.npc) : href }, score: s });
    }
  }
  const recipes: { hit: PlaceHit; score: number }[] = [];
  for (const r of E.recipes.values()) {
    const s = rank(r.name, q);
    if (s == null) continue;
    recipes.push({ hit: { kind: "Recipe", name: r.name, sub: `${r.profession}${r.skill ? ` ${r.skill}` : ""}`, href: hrefOf({ kind: "recipe", id: r.id, name: r.name }) }, score: s });
  }
  return { dungeons: best(dungeons, limit), bosses: best([...bosses.values()], limit), recipes: best(recipes, limit) };
}

export const itemHref = (id: number, name: string): string =>
  encyclopedia().items.has(id) ? `/encyclopedia/item/${id}` : `/items?q=${encodeURIComponent(name)}`;
