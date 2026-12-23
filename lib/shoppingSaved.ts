// Server-only. Shopping lists saved to an account, when its owner asked for
// that: shopping-lists/<user id>.json in the private market bucket.

import "server-only";
import { getJsonOrThrow, putJson } from "./marketStore";
import { cleanLists, type SavedLists, type ShopList } from "./shoppingLists";

const file = (user: string) => `shopping-lists/${user}.json`;

export async function readSaved(user: string): Promise<SavedLists> {
  const raw = (await getJsonOrThrow(file(user))) as Partial<SavedLists> | null;
  if (raw === null) return { rev: 0, lists: [] };
  const lists = cleanLists(raw.lists);
  // Never treat a file we can't make sense of as empty: saving would wipe it
  if (!lists || typeof raw.rev !== "number") throw new Error("shopping lists file is damaged");
  return { rev: raw.rev, lists };
}

// ok is false when they were changed somewhere else since `rev`
export async function saveLists(user: string, rev: number, lists: ShopList[]): Promise<{ ok: boolean; saved: SavedLists }> {
  const had = await readSaved(user);
  if (had.rev !== rev) return { ok: false, saved: had };
  const saved = { rev: had.rev + 1, lists };
  await putJson(file(user), saved);
  return { ok: true, saved };
}
