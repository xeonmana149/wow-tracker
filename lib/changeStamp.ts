// Server only. A short text that changes whenever something the group's
// shared pages are built from does (2026-12-24): a run, a post, a drop, or
// who may be shown. Pages that take seconds to build are kept under it, so
// they're built once per change instead of once per server copy.

import "server-only";
import { createHash } from "node:crypto";
import { runsSignature } from "./runCache";
import { supabase } from "./supabase";

const CHECK_EVERY = 30_000;
type Stamps = { all: string; shown: string };
let last: { at: number; stamp: Promise<Stamps> } | null = null;

export const changeStamp = async (): Promise<string> => (await stamps()).all;

// shown: changes when who may be shown does, or what they're called
export function stamps(): Promise<Stamps> {
  if (last && Date.now() - last.at < CHECK_EVERY) return last.stamp;
  const entry = { at: Date.now(), stamp: read() };
  last = entry;
  entry.stamp.catch(() => {
    if (last === entry) last = null;
  });
  return entry.stamp;
}

const hash = (x: unknown) => createHash("sha1").update(JSON.stringify(x)).digest("hex");
async function read(): Promise<Stamps> {
  const [runs, posts, people] = await Promise.all([
    runsSignature(),
    // How many as well: a post can be removed, or added with an earlier date
    supabase.from("activity_log").select("id", { count: "estimated" }).order("created_at", { ascending: false }).limit(1),
    supabase
      .from("characters")
      .select("id, name, level, user_id, hidden, character_type, first:loot_stats->recent->0, latest:loot_stats->recent->-1, profiles!user_id(display_name, profile_visibility, show_activity)")
      .order("id"),
  ]);
  const error = posts.error ?? people.error;
  if (!runs || error) throw new Error(error?.message ?? "the runs couldn't be checked");
  const shown = ((people.data ?? []) as unknown as Record<string, unknown>[]).map((c) => [c.id, c.name, c.user_id, c.hidden, c.profiles]);
  return { all: hash([runs, posts.count, posts.data, people.data]), shown: hash(shown) };
}
