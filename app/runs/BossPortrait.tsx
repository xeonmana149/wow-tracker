"use client";

import { useEffect, useRef, useState } from "react";
import { bossPortraitUrl } from "../../lib/instanceArt";

// A boss's Dungeon Journal portrait from Wowhead (128x64), shown at half
// size in a bronze frame. Forever's own bosses have none there, so a
// failed load leaves a skull in their place. The image can fail before
// the page is interactive (so before onError is attached), hence the
// check on mount as well.
export default function BossPortrait({ name }: { name: string }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);
  return (
    <span className="relative grid h-12 w-24 shrink-0 place-items-center overflow-hidden rounded border border-amber-900/70 bg-gradient-to-b from-neutral-800 to-neutral-950 text-xl text-amber-200/50">
      {failed ? (
        <span aria-hidden>☠</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={bossPortraitUrl(name)} alt="" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      )}
    </span>
  );
}
