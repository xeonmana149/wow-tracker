// How every search box on the site compares names (2026-12-26: "Frostmaul
// Eko", or the curly ’ phones type, found nothing). Apostrophes, dashes,
// capitals and word order don't matter.

export const plainName = (s: string) => s.toLowerCase().replace(/['’‘`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// 0 the whole name, 1 its start, 2 has every word typed, null no match
export function nameRank(name: string, query: string): number | null {
  const q = plainName(query);
  const n = plainName(name);
  if (!q) return null;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  return q.split(" ").every((w) => n.includes(w)) || n.replace(/ /g, "").includes(q.replace(/ /g, "")) ? 2 : null;
}

// An empty search box matches everything
export const nameFits = (name: string, query: string) => !plainName(query) || nameRank(name, query) !== null;

// The same for a database search: one pattern per word, for Postgres' ~*
// (PostgREST "imatch"). Only a-z and 0-9 get in, so there's nothing to escape.
export const namePatterns = (query: string) => plainName(query).split(" ").filter(Boolean).slice(0, 8).map((w) => [...w].join("['’]?"));
