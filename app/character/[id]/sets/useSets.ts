"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GearSet, SetSlot, SetsView, SlotPick, TalentBuild } from "../../../../lib/gearSets";
import { slotState } from "../../../../lib/gearSets";
import type { GoalAction } from "../../../../lib/goalTypes";
import type { PrebisInfo } from "../../../../lib/bisSlots";
import { supabase } from "../../../../lib/supabase";

export const newSetId = () => crypto.randomUUID();

async function call(url: string, method = "GET", body?: unknown): Promise<{ view: SetsView } | { error: string }> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token;
    const res = await fetch(url, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const j = await res.json();
    return res.ok ? { view: j } : { error: j.error ?? "That didn't work." };
  } catch {
    return { error: "Couldn't reach the site. Try again in a minute." };
  }
}
export const loadSets = (character: string, brief = false) => call(`/api/gear-sets?character=${character}${brief ? "&brief=1" : ""}`);
export const saveSet = (character: string, set: GearSet) => call("/api/gear-sets", "PUT", { character, set });

export type BuildDraft = Pick<TalentBuild, "id" | "name" | "code">;
export const saveBuild = (character: string, build: BuildDraft, attach?: string) => call("/api/gear-sets", "PUT", { character, build, attach });

// The build in a talent link: this site's own /talents links, or a character
// planner's. Says what's wrong with one that can't be used.
export function readBuildLink(link: string, cls: string): { code: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(link.trim(), window.location.origin);
  } catch {
    return { error: "That isn't a link." };
  }
  const code = u.searchParams.get("b") ?? u.searchParams.get("build") ?? "";
  if (!/^([0-9a-z]{4})+$/i.test(code)) return { error: "There's no talent build in that link. Use Copy link in the talent planner here." };
  const of = u.searchParams.get("class");
  if (of && of.toLowerCase() !== cls.toLowerCase()) return { error: `That's a ${of} build, and this character is a ${cls}.` };
  return { code };
}

// Shows a change at once and saves it behind; saves go one after another, so
// the last one always wins
export function useSets(characterId: string) {
  const [view, setView] = useState<SetsView | null>(null);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(0);
  const line = useRef<Promise<void>>(Promise.resolve());
  const open = useRef(0);

  useEffect(() => {
    let alive = true;
    loadSets(characterId).then((r) => {
      if (!alive) return;
      if ("view" in r) setView(r.view);
      else setError(r.error);
    });
    return () => { alive = false; };
  }, [characterId]);

  const send = useCallback((ask: () => ReturnType<typeof call>) => {
    open.current++;
    setWaiting(open.current);
    setError("");
    line.current = line.current.then(async () => {
      const r = await ask();
      open.current--;
      setWaiting(open.current);
      if ("error" in r) {
        setError(r.error);
        // Back to what's really saved
        const now = await loadSets(characterId);
        if ("view" in now && !open.current) setView(now.view);
      } else if (!open.current) setView(r.view);
    });
    return line.current;
  }, [characterId]);

  const put = useCallback((set: GearSet) => {
    setView((v) => v && { ...v, sets: v.sets.some((s) => s.id === set.id) ? v.sets.map((s) => (s.id === set.id ? set : s)) : [...v.sets, set] });
    return send(() => saveSet(characterId, set));
  }, [characterId, send]);
  const drop = useCallback((id: string) => {
    setView((v) => v && { ...v, sets: v.sets.filter((s) => s.id !== id) });
    return send(() => call("/api/gear-sets", "DELETE", { character: characterId, id }));
  }, [characterId, send]);

  const putBuild = useCallback((b: BuildDraft, attach?: string) => send(() => saveBuild(characterId, b, attach)), [characterId, send]);
  const dropBuild = useCallback((id: string) => {
    setView((v) => v && { ...v, builds: v.builds.filter((b) => b.id !== id), sets: v.sets.map((s) => (s.talents === id ? { ...s, talents: null } : s)) });
    return send(() => call("/api/gear-sets", "DELETE", { character: characterId, build: id }));
  }, [characterId, send]);

  return { view, error, saving: waiting > 0, put, drop, putBuild, dropBuild };
}

// Which set is open is in the address (?set=), so it can be linked to
const MOVED = "wft-set";
const watch = (f: () => void) => {
  window.addEventListener("popstate", f);
  window.addEventListener(MOVED, f);
  return () => {
    window.removeEventListener("popstate", f);
    window.removeEventListener(MOVED, f);
  };
};
export const useOpenSet = () => useSyncExternalStore(watch, () => new URLSearchParams(window.location.search).get("set") ?? "", () => "");
export function openSet(id: string) {
  const u = new URL(window.location.href);
  if (id) u.searchParams.set("set", id);
  else u.searchParams.delete("set");
  window.history.pushState(window.history.state, "", u);
  window.dispatchEvent(new Event(MOVED));
}

// How to get items, and what they cost (/api/items/goal-actions, 40 at a time)
const kept = new Map<string, Promise<Record<number, GoalAction>>>();
export function useActions(ids: number[], faction: string | null, name: string): Record<number, GoalAction> | null {
  const [got, setGot] = useState<Record<number, GoalAction> | null>(null);
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
  useEffect(() => {
    let alive = true;
    const all = key ? key.split(",") : [];
    const parts = Array.from({ length: Math.ceil(all.length / 40) }, (_, i) => all.slice(i * 40, i * 40 + 40).join(","));
    Promise.all(parts.map((p) => {
      const url = `/api/items/goal-actions?${new URLSearchParams({ ids: p, character: name, ...(faction ? { faction } : {}) })}`;
      let had = kept.get(url);
      if (!had) {
        had = fetch(url).then((r) => (r.ok ? r.json() : { items: {} })).then((j) => j.items ?? {}).catch(() => ({}));
        kept.set(url, had);
      }
      return had;
    })).then((l) => alive && setGot(Object.assign({}, ...l)));
    return () => { alive = false; };
  }, [key, faction, name]);
  return got;
}
// Where else an item comes from, for ones without a next step above: the
// quest, recipe or creature the site has on record (/api/items/prebis-info)
export const NOT_OUT = "Not in the game yet";
const found = new Map<string, Promise<Record<number, PrebisInfo>>>();
export function useSources(ids: number[], faction: string | null): Record<number, string> {
  const [got, setGot] = useState<Record<number, PrebisInfo>>({});
  const key = [...new Set(ids)].sort((a, b) => a - b).slice(0, 40).join(",");
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let had = found.get(key);
    if (!had) {
      had = fetch(`/api/items/prebis-info?ids=${key}`).then((r) => (r.ok ? r.json() : { items: {} })).then((j) => j.items ?? {}).catch(() => ({}));
      found.set(key, had);
    }
    void had.then((x) => alive && setGot(x));
    return () => { alive = false; };
  }, [key]);
  return Object.fromEntries(Object.entries(got).flatMap(([id, i]) => {
    const s = i.sources.find((x) => !x.later && (!x.faction || !faction || x.faction === faction));
    if (!s) return i.place ? [[id, i.place]] : i.sources.length && i.sources.every((x) => x.later) ? [[id, NOT_OUT]] : [];
    const what = s.kind === "crafted" ? `Crafted (${s.name})` : s.kind === "quest" ? `Quest: ${s.name}` : s.kind === "vendor" ? `Sold by ${s.name}` : s.name;
    return [[id, [what, s.kind === "crafted" ? "" : s.zone].filter(Boolean).join(" · ")]];
  }));
}
export const noWay = (a: GoalAction | undefined) => !!a && !a.at && !a.buy && !a.vendor && !a.craft;

// The cheapest way that takes only gold
export const cheapest = (a: GoalAction | undefined): number | null => {
  const ways = [a?.buy, a?.craft?.crafters.length ? a.craft.cost : null, a?.vendor && !a.vendor.tokens ? a.vendor.copper : null].filter((n): n is number => typeof n === "number" && n > 0);
  return ways.length ? Math.min(...ways) : null;
};

export type Need = { kind: "item" | "enchant"; slot: string; id: number; set: { id: string; name: string } };
// What a set still needs. An enchant that can't be checked isn't counted.
export function needsOf(set: Pick<GearSet, "id" | "name" | "slots">, have: SetsView["have"]): Need[] {
  return Object.entries(set.slots).flatMap(([slot, s]: [string, SetSlot]): Need[] => {
    if (!s.id) return [];
    const st = slotState(s, have);
    const at = { slot, set: { id: set.id, name: set.name } };
    return [...(st.got ? [] : [{ kind: "item" as const, id: s.id, ...at }]), ...(st.ench === "missing" && s.ench ? [{ kind: "enchant" as const, id: s.ench, ...at }] : [])];
  });
}

export type Find = { slot: string; q?: string; stat?: string; quality?: string; cls?: string; level?: number; ah?: string | null; only?: number[]; page?: number };
export async function findItems(f: Find, signal?: AbortSignal): Promise<{ items: SlotPick[]; total: number; pages: number }> {
  const p = new URLSearchParams({ slot: f.slot });
  if (f.q) p.set("q", f.q);
  if (f.stat) p.set("stat", f.stat);
  if (f.quality) p.set("quality", f.quality);
  if (f.cls) p.set("cls", f.cls);
  if (f.level) p.set("level", String(f.level));
  if (f.ah) p.set("ah", f.ah);
  if (f.only) p.set("only", f.only.join(","));
  if (f.page) p.set("page", String(f.page));
  const res = await fetch(`/api/gear-sets/items?${p}`, { signal });
  if (!res.ok) throw new Error("search");
  return res.json();
}

// The best item for a stat: one they have, else the most of it among items
// the site knows a way to get in Forever today
export async function bestFor(slot: string, stat: string, view: SetsView): Promise<number | null> {
  const { items } = await findItems({ slot, stat, cls: view.character.cls, level: view.character.level });
  if (!items.length) return null;
  const top = items.slice(0, 6);
  const j = (await fetch(`/api/items/prebis-info?ids=${top.map((i) => i.id).join(",")}`).then((r) => r.json()).catch(() => null)) as { items?: Record<number, PrebisInfo> } | null;
  const can = top.filter((i) => ["worn", "bags", "had"].includes(view.have[i.id]?.how ?? "") || j?.items?.[i.id]?.sources.some((s) => !s.later));
  const most = can[0]?.gives[stat];
  return (can.find((i) => i.gives[stat] === most && view.have[i.id]) ?? can[0])?.id ?? null;
}
