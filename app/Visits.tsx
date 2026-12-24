"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { noteView } from "./navStore";

// Remembers the characters, items and encyclopedia pages opened, for the
// search box's Recently viewed list (navStore.ts, this browser only)
const KINDS: Record<string, string> = {
  item: "Item", npc: "NPC", quest: "Quest", dungeon: "Dungeon", recipe: "Recipe", set: "Gear set", faction: "Reputation", object: "Object", book: "Book", ability: "Ability", family: "Pet family",
};

function kindOf(path: string): string | null {
  if (/^\/character\/[^/]+$/.test(path)) return "Character";
  if (/^\/auction\/item\/\d+$/.test(path)) return "Auction price";
  return KINDS[/^\/encyclopedia\/([^/]+)\/[^/]+$/.exec(path)?.[1] ?? ""] ?? null;
}

export default function Visits() {
  const path = usePathname();
  useEffect(() => {
    const kind = kindOf(path);
    if (!kind) return;
    // The name is on the page itself, which can arrive after the address
    let tries = 0;
    const timer = setInterval(() => {
      const label = (document.querySelector("main [data-page-name]") ?? (kind === "Auction price" ? null : document.querySelector("main h1")))?.textContent?.trim();
      if (label && label !== "404") noteView({ href: path, label: label.slice(0, 80), kind });
      if (label || ++tries > 20) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [path]);
  return null;
}
