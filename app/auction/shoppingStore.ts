"use client";

// Shopping lists live in this browser. When their owner turns it on, they're
// saved to the account too (/api/shopping-lists): each change is made here
// first, then sent. If another device got in first, the changes are redone
// on top of its copy.

import { supabase } from "../../lib/supabase";
import { addEntry, cleanEntries, cleanLists, keepBoth, type Change, type ListEntry, type SavedLists, type ShopList } from "../../lib/shoppingLists";

export type { ListEntry };
// account: the user id they're saved to. dirty: something here isn't sent yet.
export type ShopState = { rev: number; lists: ShopList[]; active: string; account: string | null; dirty: boolean };

const KEY = "wft-ah-lists";
const OLD_KEY = "wft-ah-shopping"; // the single list, before 2026-12-24
const EVENT = "wft-ah-shopping-changed";
const FIRST = "first";

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// The stored text as-is: a stable value for useSyncExternalStore.
export function readRaw(): string {
  try {
    return localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? "";
  } catch {
    return "";
  }
}

export function parseState(raw: string): ShopState {
  const none: ShopState = { rev: 0, lists: [], active: FIRST, account: null, dirty: false };
  try {
    const x = raw ? JSON.parse(raw) : null;
    if (Array.isArray(x)) {
      const items = cleanEntries(x);
      return items.length ? { ...none, lists: [{ id: FIRST, name: "My list", items, have: {} }] } : none;
    }
    const lists = cleanLists(x?.lists);
    if (!lists) return none;
    return {
      rev: typeof x.rev === "number" ? x.rev : 0,
      lists,
      active: lists.some((l) => l.id === x.active) ? x.active : lists[0]?.id ?? FIRST,
      account: typeof x.account === "string" ? x.account : null,
      dirty: x.dirty === true,
    };
  } catch {
    return none;
  }
}

const read = () => parseState(readRaw());

function write(s: ShopState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private window or storage blocked - the lists just won't persist.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onListChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

export const pickList = (id: string) => write({ ...read(), active: id });

export function changeLists(change: Change, active?: string) {
  const s = read();
  write({ ...s, lists: change(s.lists), active: active ?? s.active, dirty: s.account !== null });
  if (s.account) {
    waiting.push(change);
    clearTimeout(timer);
    timer = setTimeout(send, 700);
  }
}

export function addToList(kind: ListEntry["kind"], id: number, n = 1) {
  const { active } = read();
  changeLists(addEntry(active, kind, id, n));
}

// ---- Saving to the account

const waiting: Change[] = []; // made here, not sent yet
let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;

type Answer = { status: number; body: SavedLists | null; user: string | null; error: string };

async function call(save?: SavedLists): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const user = data.session?.user.id ?? null;
  if (!token) return { status: 401, body: null, user, error: "Log in first." };
  try {
    const res = await fetch("/api/shopping-lists", {
      method: save ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(save ? { "Content-Type": "application/json" } : {}) },
      ...(save ? { body: JSON.stringify(save) } : {}),
    });
    const json = await res.json();
    const ok = res.ok || res.status === 409;
    return { status: res.status, body: ok ? json : null, user, error: ok ? "" : json.error ?? "That didn't work." };
  } catch {
    return { status: 0, body: null, user, error: "Couldn't reach the site. Try again in a minute." };
  }
}

// Only ever to the account they were saved to, whoever is logged in now
async function mine(account: string): Promise<boolean> {
  return (await supabase.auth.getSession()).data.session?.user.id === account;
}

async function send(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (let tries = 0; tries < 4; tries++) {
      const s = read();
      if (!s.account || !s.dirty || !(await mine(s.account))) return;
      const sent = waiting.length;
      const a = await call({ rev: s.rev, lists: s.lists });
      if (!a.body) return; // stays dirty, so the next change or visit tries again
      const now = read();
      if (now.account !== s.account) return;
      if (a.status === 409) {
        // Changes from before a reload can't be redone, so both copies are kept
        write({ ...now, rev: a.body.rev, lists: waiting.length ? waiting.reduce((l, c) => c(l), a.body.lists) : keepBoth(a.body.lists, now.lists, newId) });
        continue;
      }
      waiting.splice(0, sent);
      write({ ...now, rev: a.body.rev, dirty: waiting.length > 0 });
      if (!waiting.length) return;
    }
  } finally {
    busy = false;
  }
}

// Picks up changes from other devices, or sends what's left over here
export async function refreshLists(): Promise<void> {
  const s = read();
  if (!s.account || !(await mine(s.account))) return;
  if (s.dirty) return send();
  const a = await call();
  const now = read();
  if (a.body && now.account === s.account && !now.dirty && a.body.rev !== now.rev) write({ ...now, rev: a.body.rev, lists: a.body.lists });
}

// What the account has now, to decide what to do with this browser's lists
export async function lookAtAccount(): Promise<{ user: string; saved: SavedLists } | { error: string; signedOut: boolean }> {
  const a = await call();
  return a.body && a.user ? { user: a.user, saved: a.body } : { error: a.error, signedOut: a.status === 401 };
}

export async function saveToAccount(user: string, saved: SavedLists, use: "both" | "account"): Promise<void> {
  const s = read();
  waiting.length = 0;
  const lists = use === "both" ? keepBoth(saved.lists, s.lists, newId) : saved.lists;
  write({ ...s, rev: saved.rev, lists, account: user, dirty: use === "both" });
  if (use === "both") await send();
}

// The account's copy stays as it is
export function stopSaving() {
  waiting.length = 0;
  write({ ...read(), account: null, dirty: false, rev: 0 });
}
