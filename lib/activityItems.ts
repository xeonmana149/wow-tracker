"use client";

// Item names in activity posts (2026-12-18, "where it says something like
// equipped in activity can we actually have it link or be a tooltip to item
// or both"). Posts only store their text, so the item is found by name in
// the items table and shown as a link to its Wowhead Forever page, which
// also gives the hover tooltip (the same as loot on the run page).

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { iconUrlForFileId } from "./icons";

export type FeedItem = { id: number; name: string; color: string | null; icon: string | null };

const QUALITY = "(?:Poor|Common|Uncommon|Rare|Epic|Legendary)";
// Each splits a post into [text before, item name, text after]
const PATTERNS: RegExp[] = [
  new RegExp(`^(.*?\\bequipped )(.+?)((?: \\(${QUALITY}\\))?)$`),
  new RegExp(`^(.*?\\b(?:looted|won|crafted|created|received|traded) )(.+?)( \\(${QUALITY}\\).*)$`),
  /^(.*?\bsold )(.+?)((?: x\d+)? on the Auction House.*)$/,
  /^(.*?\bbought )(.+?)((?: x\d+)? from the Auction House.*)$/,
];
export const ITEM_KINDS = new Set([
  "epic_gear",
  "item_won",
  "item_looted",
  "item_crafted",
  "item_traded",
  "ah_sale",
  "ah_purchase",
]);

export function splitItem(kind: string, text: string): [string, string, string] | null {
  if (!ITEM_KINDS.has(kind)) return null;
  for (const re of PATTERNS) {
    const m = text.match(re);
    if (m && m[2].trim()) return [m[1], m[2], m[3]];
  }
  return null;
}

// name -> item (null once looked up and not found), shared by every feed
const cache = new Map<string, FeedItem | null>();
let pending: Promise<void> | null = null;

function iconUrl(icon: unknown): string | null {
  if (icon == null || icon === "") return null;
  if (typeof icon === "string" && /^https?:/.test(icon)) return icon;
  if (typeof icon === "number" || /^\d+$/.test(String(icon))) return iconUrlForFileId(icon as number);
  return `https://wow.zamimg.com/images/wow/icons/large/${String(icon).toLowerCase()}.jpg`;
}

// Not in the items table (new raid items): ask Wowhead by name. undefined =
// it couldn't be asked just now, so a later page view tries again.
const QUALITY_HEX = ["9d9d9d", "ffffff", "1eff00", "0070dd", "a335ee", "ff8000"];
async function fromWowhead(name: string): Promise<FeedItem | null | undefined> {
  try {
    const res = await fetch(`/api/items/by-name?name=${encodeURIComponent(name)}`);
    if (!res.ok) return undefined;
    const { item } = (await res.json()) as { item: { id: number; icon: string | null; quality: number | null } | null };
    if (!item) return null;
    const hex = item.quality != null ? QUALITY_HEX[item.quality] : undefined;
    return { id: item.id, name, color: hex ? `#${hex}` : null, icon: iconUrl(item.icon) };
  } catch {
    return undefined;
  }
}

async function lookUp(names: string[]) {
  const missing = [...new Set(names)].filter((n) => !cache.has(n));
  if (missing.length === 0) return;
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    const { data, error } = await supabase
      .from("items")
      .select("id, name, quality_color, icon, hidden")
      .in("name", chunk);
    if (error) continue; // try again on a later view
    const rows = (data ?? []) as { id: number; name: string; quality_color: string | null; icon: unknown; hidden: boolean | null }[];
    const unknown: string[] = [];
    const noIcon: FeedItem[] = [];
    for (const name of chunk) {
      const matches = rows.filter((r) => r.name === name);
      const best = matches.find((r) => !r.hidden) ?? matches[0];
      if (!best) {
        unknown.push(name);
        continue;
      }
      const item = { id: best.id, name, color: best.quality_color ? `#${best.quality_color}` : null, icon: iconUrl(best.icon) };
      cache.set(name, item);
      if (!item.icon) noIcon.push(item);
    }
    await Promise.all([
      ...unknown.map(async (name) => {
        const item = await fromWowhead(name);
        if (item !== undefined) cache.set(name, item);
      }),
      ...noIcon.map(async (item) => {
        item.icon = (await fromWowhead(item.name))?.icon ?? null;
      }),
    ]);
  }
}

// The items named in these posts, looked up once and kept for the page.
export function useActivityItems(posts: { kind: string; text: string }[]): Map<string, FeedItem | null> {
  const [, setVersion] = useState(0);
  const key = posts
    .map((p) => splitItem(p.kind, p.text)?.[1])
    .filter((n): n is string => !!n)
    .join("\u0001");
  useEffect(() => {
    const names = key ? key.split("\u0001") : [];
    if (names.every((n) => cache.has(n))) return;
    let cancelled = false;
    const run = (pending ?? Promise.resolve()).then(() => lookUp(names));
    pending = run.catch(() => undefined);
    run.then(
      () => !cancelled && setVersion((v) => v + 1),
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  return cache;
}
