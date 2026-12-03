"use client";

import { useState } from "react";
import { bossPortraitUrl } from "../../lib/instanceArt";

// A boss's Dungeon Journal portrait from Wowhead (128x64), shown at half
// size in a bronze frame. Forever's own bosses have none there, so a
// failed load leaves a skull in their place.
export default function BossPortrait({ name }: { name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative grid h-12 w-24 shrink-0 place-items-center overflow-hidden rounded border border-amber-900/70 bg-gradient-to-b from-neutral-800 to-neutral-950 text-xl text-amber-200/50">
      {failed ? (
        <span aria-hidden>☠</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={bossPortraitUrl(name)} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      )}
    </span>
  );
}
