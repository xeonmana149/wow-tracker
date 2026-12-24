"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { gearScoreColor, type GearScore } from "../lib/gearScore";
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

export function lookSaved(kind: "account" | "character", id: string, look: Look) {
  try {
    localStorage.setItem(CHANGED, String(Date.now()));
  } catch {}
  const at = kind === "account" ? "looks" : "chars";
  if (data) data = { ...data, [at]: { ...data[at], [id]: look } };
  for (const w of watchers) w();
}

export const frameClass = (frame: string | null | undefined) => (frame ? `look-frame look-frame-${frame}` : "");
export const nameClass = (color: string | null | undefined) => (color ? `look-name look-name-${color}` : "");

// The frame a character picked, for its portrait (/api/avatar/<id>)
export function useFrame(src: string | null | undefined): string {
  const all = useLooks();
  const id = src?.startsWith("/api/avatar/") ? src.slice(12) : null;
  return frameClass(id && all ? all.chars[id]?.frame : null);
}

// Beside whoever was MVP of last week, until the next one
function MvpBadge({ id }: { id: string }) {
  if (!useLooks()?.mvp?.includes(id)) return null;
  return <span title="MVP of last week" className="ml-1.5 inline-block rounded border border-amber-400/70 bg-amber-500/20 px-1 align-middle font-sans text-[10px] font-bold leading-4 tracking-wide text-amber-300">MVP</span>;
}

// A player's name in their colour. badge: false where MVP is already said
export function PlayerName({ id, name, badge = true }: { id: string; name: string; badge?: boolean }) {
  return <><span className={nameClass(useLooks()?.looks[id]?.color)}>{name}</span>{badge && <MvpBadge id={id} />}</>;
}

export const gearScoreTitle = (g: GearScore) => `GearScore ${g.score}, average item level ${g.level}. Worked out from the gear at the last sync, with TacoTip's formula.`;

// A character's GearScore. gear: when the page already has it
export function GearScoreText({ id, gear, before = "" }: { id: string; gear?: GearScore | null; before?: string }) {
  const all = useLooks()?.gear?.[id];
  const g = gear === undefined ? all : gear;
  return g ? <span className="whitespace-nowrap" title={gearScoreTitle(g)}>{before}GS <b style={{ color: gearScoreColor(g.score) }}>{g.score}</b></span> : null;
}

// A character's name with the title it earned
export function CharacterName({ id, name }: { id: string; name: string }) {
  return <><TitledPlayer name={name} look={useLooks()?.chars[id]} /><MvpBadge id={id} /></>;
}

// The same title as a small nameplate, above the name on its own page
export function CharacterTitle({ id }: { id: string }) {
  const { before, after } = titleParts(useLooks()?.chars[id]);
  const says = (before || after.replace(/^,/, "")).trim();
  return says ? <p className="mb-0.5 text-sm font-semibold text-amber-200">{says}</p> : null;
}

// Around a character's picture. ring: the class colour, for those without a
// frame (it showed around the edge of one)
export function CharacterFrame({ id, ring, children }: { id: string; ring?: string; children: ReactNode }) {
  const frame = useLooks()?.chars[id]?.frame;
  return <span className="inline-block shrink-0 rounded-full" style={ring && !frame ? { boxShadow: `0 0 0 2px ${ring}` } : undefined}>{children}</span>;
}
// The big picture on a character's page
export function CharacterCrest({ id, children }: { id: string; children: ReactNode }) {
  const frame = useLooks()?.chars[id]?.frame;
  return frame ? <span className={`relative inline-block shrink-0 rounded-full ${frameClass(frame)}`}>{children}</span> : <>{children}</>;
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
