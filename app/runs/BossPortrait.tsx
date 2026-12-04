"use client";

import { useEffect, useRef, useState } from "react";
import { bossPortraitUrl } from "../../lib/instanceArt";

// A boss's Dungeon Journal portrait from Wowhead (128x64), shown at half
// size in a bronze frame. Forever's own bosses have none there, so a
// failed load moves on to `fallback` (the boss's screenshot from Wowhead's
// Forever dungeon guide, lib/foreverDungeons.ts) and then to a skull. The
// image can fail before the page is interactive (so before onError is
// attached), hence the check on mount as well.
export default function BossPortrait({ name, fallback }: { name: string; fallback?: string | null }) {
  const sources = [bossPortraitUrl(name), fallback].filter((s): s is string => !!s);
  const [at, setAt] = useState(0);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setAt((n) => (n === at ? n + 1 : n));
  }, [at]);
  const src = sources[at];
  return (
    <span className="relative grid h-12 w-24 shrink-0 place-items-center overflow-hidden rounded border border-amber-900/70 bg-gradient-to-b from-neutral-800 to-neutral-950 text-xl text-amber-200/50">
      {!src ? (
        <span aria-hidden>☠</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          ref={img}
          src={src}
          alt=""
          onError={() => setAt((n) => (n === at ? n + 1 : n))}
          className="h-full w-full object-cover"
          // Wowhead's screenshots are square full-body model renders, so
          // they're framed on the head and shoulders (2026-12-04: centred,
          // they showed only the boss's belly)
          style={src === fallback ? { transform: "scale(1.6)", transformOrigin: "50% 20%", objectPosition: "50% 0%" } : undefined}
        />
      )}
    </span>
  );
}
