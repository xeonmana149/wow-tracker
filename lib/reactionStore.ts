// Server-only. Reactions, one small file per account in the market bucket
// (reactions/<user id>.json). Every page asks for them, so each server keeps
// the files for half a minute; changing one always reads the saved copy.

import "server-only";
import { voteDue } from "./awardStore";
import { getJsonOrThrow, putJson } from "./marketStore";
import { EMOJI, type Emoji, type SocialView } from "./reactions";
import { say, where } from "./rivalries";
import { rivalsFor } from "./rivalryStore";
import { supabase } from "./supabase";

type Saved = { post: string; to: string; e: Emoji; at: number };
type File = { v: 1; list: Saved[] };
const file = (user: string) => `reactions/${user}.json`;
const MAX = 300;
const KEEP_MS = 30_000;
const RECENT = 3 * 86400;

async function read(user: string): Promise<File> {
  const f = (await getJsonOrThrow(file(user))) as File | null;
  if (f === null) return { v: 1, list: [] };
  if (f.v !== 1 || !Array.isArray(f.list)) throw new Error("reactions file is damaged");
  return { v: 1, list: f.list.filter((r) => r && typeof r.post === "string" && typeof r.to === "string" && EMOJI.includes(r.e) && typeof r.at === "number") };
}

const kept = new Map<string, { at: number; f: Promise<File> }>();
function recent(user: string): Promise<File> {
  const had = kept.get(user);
  if (had && Date.now() - had.at < KEEP_MS) return had.f;
  const f = read(user);
  kept.set(user, { at: Date.now(), f });
  f.catch(() => kept.delete(user));
  return f;
}

// The accounts with a character on the site
let people: { at: number; list: Promise<{ id: string; name: string }[]> } | null = null;
function members() {
  if (people && Date.now() - people.at < 5 * 60_000) return people.list;
  const list = (async () => {
    const { data, error } = await supabase.from("characters").select("user_id, profiles!user_id(display_name, profile_visibility, show_activity)").eq("hidden", false);
    if (error) throw new Error(error.message);
    const out = new Map<string, string>();
    for (const c of (data ?? []) as unknown as { user_id: string | null; profiles: { display_name: string | null; profile_visibility: string | null; show_activity: boolean | null } | null }[])
      if (c.user_id && c.profiles && c.profiles.profile_visibility !== "private" && c.profiles.show_activity !== false) out.set(c.user_id, c.profiles.display_name ?? "Unknown");
    return [...out].map(([id, name]) => ({ id, name }));
  })();
  const entry = { at: Date.now(), list };
  people = entry;
  list.catch(() => people === entry && (people = null));
  return list;
}

export async function socialView(me: string): Promise<SocialView> {
  const list = await members();
  if (!list.some((p) => p.id === me)) return { me, canReact: false, posts: {}, toMe: null, challenges: [], awards: null };
  const [files, sent, awards] = await Promise.all([
    Promise.all(list.map((p) => recent(p.id))),
    rivalsFor(me, list).catch((e) => (console.error("challenges:", e), [])),
    list.length > 1 ? voteDue(me).catch((e) => (console.error("awards due:", e), null)) : null,
  ]);
  const posts: SocialView["posts"] = {};
  const names = new Set<string>();
  let last = 0;
  const since = Date.now() / 1000 - RECENT;
  files.forEach((f, i) => {
    for (const r of f.list) {
      (posts[r.post] ??= []).push({ by: list[i].id, name: list[i].name, e: r.e });
      if (r.to === me && list[i].id !== me && r.at > since) {
        names.add(list[i].name);
        last = Math.max(last, r.at);
      }
    }
  });
  return { me, canReact: true, posts, toMe: last ? { names: [...names], last } : null, challenges: sent.map((c) => ({ id: c.id, name: c.name, text: `beat ${say(c.kind, c.mark)} ${where(c)}`, end: c.end })), awards };
}

export async function react(me: string, post: string, e: Emoji | null): Promise<string | null> {
  if (!(await members()).some((p) => p.id === me)) return "You need a character on the site to react.";
  const f = await read(me);
  let list = f.list.filter((r) => r.post !== post);
  if (e) {
    const { data } = await supabase.from("activity_log").select("user_id").eq("id", post).maybeSingle();
    if (!data) return "That post isn't there any more.";
    if (data.user_id === me) return "That's your own post.";
    list = [{ post, to: data.user_id as string, e, at: Math.floor(Date.now() / 1000) }, ...list].slice(0, MAX);
  }
  const next: File = { v: 1, list };
  await putJson(file(me), next);
  kept.set(me, { at: Date.now(), f: Promise.resolve(next) });
  return null;
}
