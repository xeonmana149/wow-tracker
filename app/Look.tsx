"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { titleParts, type AllLooks, type Look } from "../lib/looks";

// Everyone's cosmetics, asked for once per visit and shared by every name
// and picture on the page
let data: AllLooks | null = null;
let asked = false;
const watchers = new Set<() => void>();
const CHANGED = "wft-look-changed"; // when this browser last saved a change

function load() {
  if (asked) return;
  asked = true;
  let v = 0;
  try {
    v = Number(localStorage.getItem(CHANGED)) || 0;
  } catch {}
  // The shared copy can be a few minutes behind the visitor's own change
  fetch(`/api/looks${Date.now() - v < 20 * 60_000 ? `?v=${v}` : ""}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: AllLooks | null) => {
      if (!d) return;
      data = d;
      for (const w of watchers) w();
    })
    .catch(() => {});
}
const watch = (f: () => void) => {
  watchers.add(f);
  load();
  return () => void watchers.delete(f);
};
export const useLooks = () => useSyncExternalStore(watch, () => data, () => null);

export function lookSaved(user: string, look: Look) {
  try {
    localStorage.setItem(CHANGED, String(Date.now()));
  } catch {}
  if (data) data = { ...data, looks: { ...data.looks, [user]: look } };
  for (const w of watchers) w();
}

export const frameClass = (frame: string | null | undefined) => (frame ? `look-frame look-frame-${frame}` : "");
export const nameClass = (color: string | null | undefined) => (color ? `look-name look-name-${color}` : "");

// Frame for a character's portrait (/api/avatar/<id>), by whose it is
export function useFrame(src: string | null | undefined): string {
  const all = useLooks();
  const id = src?.startsWith("/api/avatar/") ? src.slice(12) : null;
  return frameClass(id && all ? all.looks[all.chars[id]]?.frame : null);
}

// A player's name in their colour, with their title when asked
export function PlayerName({ id, name, title = false }: { id: string; name: string; title?: boolean }) {
  const look = useLooks()?.looks[id];
  return title ? <TitledPlayer name={name} look={look} /> : <span className={nameClass(look?.color)}>{name}</span>;
}

// "Coinmaster Name", "Name the Peerless", "Name, Professionally Unemployed"
export function TitledPlayer({ name, look }: { name: string; look: Look | null | undefined }) {
  const { before, after } = titleParts(look);
  const says = "font-normal text-amber-200/90";
  return <span className="[overflow-wrap:anywhere]">{before && <span className={says}>{before}</span>}<span className={nameClass(look?.color)}>{name}</span>{after && <span className={says}>{after}</span>}</span>;
}

// Around an account's own picture
export function AccountFrame({ id, children }: { id: string; children: ReactNode }) {
  return <span className={`relative inline-block shrink-0 rounded-full ${frameClass(useLooks()?.looks[id]?.frame)}`}>{children}</span>;
}
