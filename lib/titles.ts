// Character titles (2026-12-04, "add titles to character page, leaderboards,
// wherever relevant ... a different colour to be obvious its a title").
//
// A title is kept the way the game writes it, with {name} where the name
// goes: "Sergeant {name}", "{name} the Explorer". It comes from the addon
// (1.9.29+, saved in characters.pvp.title, "" for no title) or, until a
// character syncs on that, the Forever armory's own "title".

import { pvpRankName } from "./pvpRank";

// Colour codes taken out; only something with {name} in it counts
export function cleanTitle(raw: string): string {
  const t = raw.replace(/\|c[0-9a-fA-F]{8}|\|r/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!t.includes("{name}")) return "";
  return t === "{name}" ? "" : t;
}

// The words before and after the name, e.g. ["Sergeant", ""] or ["", "the Explorer"]
export function titleParts(title: string | null | undefined): { before: string; after: string } | null {
  if (typeof title !== "string") return null;
  const t = cleanTitle(title);
  if (!t) return null;
  const [before, after = ""] = t.split("{name}");
  return { before: before.trim(), after: after.trim() };
}

// The stored title, else the armory's; null when neither knows one
export function characterTitle(pvp: unknown, armoryTitle?: string | null): string | null {
  const stored = pvp && typeof pvp === "object" ? (pvp as { title?: unknown }).title : undefined;
  if (typeof stored === "string") return cleanTitle(stored) || null;
  return typeof armoryTitle === "string" ? cleanTitle(armoryTitle) || null : null;
}

// For lists that only have the stored character (leaderboards, friends):
// the stored title, else the PvP rank's, which the game shows as a title
// once ranked ("Sergeant {name}")
export function shownTitle(c: {
  pvp?: unknown;
  top_pvp_rank?: number | null;
  faction?: string | null;
}): string | null {
  const stored = c.pvp && typeof c.pvp === "object" ? (c.pvp as { title?: unknown }).title : undefined;
  if (typeof stored === "string") return cleanTitle(stored) || null;
  const rank = c.top_pvp_rank ?? 0;
  if (rank <= 0) return null;
  const name = pvpRankName(rank, c.faction, (c.pvp as { rankName?: string } | null)?.rankName);
  return name ? `${name} {name}` : null;
}
