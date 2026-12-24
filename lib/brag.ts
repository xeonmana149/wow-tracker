// Server-only. What goes on a brag card. Everything is read from what the
// site recorded, never from the link, so a card can't claim something that
// didn't happen. Private and hidden players have none.

import "server-only";
import { bragTitle } from "./bragKinds";
import { KIND_NAME, say, where, type RivalKind } from "./rivalries";
import { bestOf } from "./rivalryStore";
import { supabase } from "./supabase";

export type Brag = { title: string; who: string; cls: string | null; characterId: string | null; big: string; small: string | null; at: string | null };
export type BragQuery = { post?: string; user?: string; kind?: string; what?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function bragFor(q: BragQuery): Promise<Brag | null> {
  if (q.post) {
    if (!UUID.test(q.post)) return null;
    const { data: p, error } = await supabase.from("activity_log").select("user_id, character_id, character_name, kind, label, created_at, characters(name, class, hidden)").eq("id", q.post).maybeSingle();
    if (error) throw new Error(error.message);
    const title = p && bragTitle(p.kind);
    if (!p || !title) return null;
    const c = p.characters as unknown as { name: string; class: string; hidden: boolean | null } | null;
    const { data: owner, error: e2 } = await supabase.from("profiles").select("display_name, profile_visibility, show_activity").eq("id", p.user_id).maybeSingle();
    if (e2) throw new Error(e2.message);
    if (!owner || owner.profile_visibility === "private" || owner.show_activity === false || c?.hidden || (p.character_id && !c)) return null;
    const who = c?.name ?? owner.display_name ?? "Unknown";
    const text = String(p.label);
    return { title, who, cls: c?.class ?? null, characterId: p.character_id, big: cap(text.startsWith(`${who} `) ? text.slice(who.length + 1) : text), small: null, at: p.created_at };
  }
  if (q.user && UUID.test(q.user) && (q.kind === "clear" || q.kind === "dps" || q.kind === "parse") && q.what) {
    const b = await bestOf(q.user, q.kind, q.what);
    if (!b) return null;
    const kind: RivalKind = q.kind;
    return { title: `Personal best: ${KIND_NAME[kind].toLowerCase()}`, who: b.char.name, cls: b.char.cls, characterId: b.char.id, big: cap(say(kind, b.value)), small: cap(where({ kind, what: q.what })), at: new Date(b.at * 1000).toISOString() };
  }
  return null;
}
export const bragPath = (q: BragQuery) => {
  const p = new URLSearchParams();
  for (const k of ["post", "user", "kind", "what"] as const) if (q[k]) p.set(k, q[k]);
  return p.toString();
};
