// Server-only. Every blue or better item a character has looted. The game
// addon only remembers the last 25 (characters.loot_stats.recent), so each
// sync adds the new ones to one small private file per character:
// finds/<character id>.json in the market bucket.

import "server-only";
import type { LootFind } from "./lootStats";
import { getJsonOrThrow, listFiles, putJson } from "./marketStore";

const file = (character: string) => `finds/${character}.json`;
const MAX_FINDS = 2000;
const keyOf = (f: LootFind) => `${f.at}|${f.link}`;

export async function readFinds(character: string): Promise<LootFind[]> {
  const raw = await getJsonOrThrow(file(character));
  if (raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("finds file is damaged");
  return raw as LootFind[];
}

// Which characters have a file, so the rest needn't be asked for. Null when
// that can't be told.
export async function charactersWithFinds(): Promise<Set<string> | null> {
  const names = await listFiles("finds");
  return names && new Set(names.map((n) => n.replace(/\.json$/, "")));
}

// `had` is what the last sync sent: with nothing new there's nothing to save
export async function keepFinds(character: string, had: LootFind[], now: LootFind[]): Promise<void> {
  const known = new Set(had.map(keyOf));
  if (now.every((f) => known.has(keyOf(f)))) return;
  const all = new Map((await readFinds(character)).map((f) => [keyOf(f), f]));
  for (const f of [...had, ...now]) all.set(keyOf(f), f);
  await putJson(file(character), [...all.values()].sort((a, b) => a.at - b.at).slice(-MAX_FINDS));
}
