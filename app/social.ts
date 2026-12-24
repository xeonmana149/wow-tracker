"use client";

import { useSyncExternalStore } from "react";
import type { Emoji, SocialView } from "../lib/reactions";
import { supabase } from "../lib/supabase";

// Reactions on activity posts, shared by every feed on the page
type Answer = { ok: true; data: SocialView } | { ok: false; error: string };
let view: SocialView | null = null;
let asked = 0;
let going: Promise<Answer> | null = null;
const watchers = new Set<() => void>();
const FRESH = 60_000;

async function call(set?: { post: string; e: Emoji | null }): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: "Log in first." };
  try {
    const res = await fetch("/api/reactions", {
      method: set ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(set ? { "Content-Type": "application/json" } : {}) },
      ...(set ? { body: JSON.stringify(set) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}
function take(a: Answer): Answer {
  if (a.ok) {
    view = a.data;
    for (const w of watchers) w();
  }
  return a;
}

// Asks at most once a minute, and once for everything asking together
export function loadSocial(): Promise<Answer> {
  if (going && Date.now() - asked < FRESH) return going;
  asked = Date.now();
  const p = (going = call().then(take));
  p.then((a) => {
    if (!a.ok && going === p) going = null;
  });
  return p;
}
export async function react(post: string, e: Emoji | null): Promise<string | null> {
  const a = take(await call({ post, e }));
  if (!a.ok) return a.error;
  going = Promise.resolve(a);
  asked = Date.now();
  return null;
}
// They've voted on last week's awards, so stop asking for it
export function voted() {
  if (view) view = { ...view, awards: null };
  if (view) going = Promise.resolve({ ok: true, data: view });
  for (const w of watchers) w();
}
export function forgetSocial() {
  view = null;
  going = null;
  for (const w of watchers) w();
}
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
export const useSocial = () => useSyncExternalStore(watch, () => view, () => null);
