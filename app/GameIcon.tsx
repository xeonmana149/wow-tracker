"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { iconUrl, wowIconUrl } from "../lib/icons";
import { useFrame } from "./Look";

// Tooltip sizing/positioning constants - mirrors the approach in
// ActivityAchievementIcon.tsx (2026-09-25): a fixed-position portal
// rendered into document.body, computed from the anchor's own
// getBoundingClientRect() and clamped to the viewport, so it can never be
// clipped by a scrollable/opacity-reduced ancestor (e.g. the Activity
// feed's overflow-y-auto list). GameIcon used to render its tooltip
// in-flow via group-hover, which had that exact clipping bug everywhere
// it appeared inside a scrollable container - not just achievement
// badges, but every class/race/profession icon too (reported via a
// clipped "PALADIN" tooltip in the Activity feed).
const TOOLTIP_GAP = 8;

type TooltipPos = {
  centerX: number;
  openAbove: boolean;
  top: number;
};

// Centers on the anchor's actual midpoint and lets CSS transform:
// translateX(-50%) center the box around that point using its REAL
// rendered width, whatever that turns out to be - the box is `w-max`, so
// a short label like "Paladin" is much narrower than a long achievement
// name, and assuming a fixed width here (as an earlier version of this
// did) put the box's on-screen center at half that assumed width away
// from the icon instead of centered on it.
function computeTooltipPos(rect: DOMRect, minSpaceAbove = 60): TooltipPos {
  const centerX = rect.left + rect.width / 2;
  const openAbove = rect.top > minSpaceAbove;
  const top = openAbove ? rect.top - TOOLTIP_GAP : rect.bottom + TOOLTIP_GAP;
  return { centerX, openAbove, top };
}

export default function GameIcon({
  name,
  src,
  label,
  size = 32,
  round = false,
  preview = false,
}: {
  // Local icon by name (looked up under /talent-icons/) - used for
  // classes, races and professions, which are bundled locally.
  name?: string | null;
  // A direct image URL - used for achievement badges, which pull from the
  // live Wowhead/zamimg icon CDN instead (see wowIconUrl in lib/icons.ts),
  // since there are far more of those than are worth bundling locally.
  // Tried before `name` when both are given (character portraits, which
  // fall back to the class icon).
  src?: string | null;
  label: string;
  size?: number;
  round?: boolean;
  // Blows the same art up big enough to actually see the detail in it,
  // same idea as TierFramedIcon's own hover preview (2026-10-03, "the
  // hover bigger icon and more info should work ... including the one
  // offs"). Off by default - this component also renders every class/
  // race/profession icon on the site, where a label-only tooltip is all
  // that's wanted, so callers opt in per-icon (flat achievement badges do).
  preview?: boolean;
}) {
  // Which candidate URL is being tried. A named icon tries the bundled copy
  // first, then Wowhead's icon CDN - game data now updates live (see
  // lib/server-data.ts), so a newly added talent/racial/perk icon may not be
  // bundled under /talent-icons/ yet.
  const [pos, setPos] = useState<TooltipPos | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const shape = round ? "rounded-full" : "rounded";
  // A src that fails (a character portrait the armory doesn't have) falls
  // back to the named icon when one is given too.
  const candidates = [src, ...(name ? [iconUrl(name), wowIconUrl(name)] : [])].filter((u): u is string => !!u);
  const candidateKey = candidates.join("|");
  // Tied to the URLs it counts for, so a new icon (src/name changed) always
  // starts again from its first candidate.
  const [tries, setTries] = useState({ key: candidateKey, n: 0 });
  const attempt = tries.key === candidateKey ? tries.n : 0;
  const resolvedSrc = candidates[attempt] ?? null;
  const failed = !resolvedSrc;
  const previewSize = 160;
  const frame = useFrame(src); // one its player unlocked


  function showTooltip() {
    if (!anchorRef.current) return;
    // A preview tooltip is taller (room for the big art above the label),
    // so it needs more headroom before it's willing to flip and open above
    // the icon instead of below it.
    setPos(computeTooltipPos(anchorRef.current.getBoundingClientRect(), preview ? previewSize + 80 : 60));
  }

  function hideTooltip() {
    setPos(null);
  }

  // The wrapper's size (set here, via inline style) is what's authoritative
  // for the icon's box - the image/fallback tile inside just fills it
  // completely (h-full w-full), rather than trying to size itself. That
  // way nothing about a surrounding flex row (stretch, wrapping, etc.) can
  // squash or stretch the icon into a non-square oval - its box can't move.
  return (
    <span
      ref={anchorRef}
      className={`relative inline-block shrink-0 align-middle ${round ? frame : ""}`}
      style={{ width: size, height: size }}
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
    >
      {!resolvedSrc || failed ? (
        <span
          className={`flex h-full w-full items-center justify-center border border-amber-900/70 bg-neutral-900 text-[10px] font-bold text-amber-200 ${shape}`}
        >
          {label.slice(0, 2).toUpperCase()}
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedSrc}
          alt={label}
          draggable={false}
          onError={() => setTries({ key: candidateKey, n: attempt + 1 })}
          className={`h-full w-full border border-amber-900/70 object-cover ${shape}`}
        />
      )}

      {/* Portal-based tooltip - rendered into document.body at
          position: fixed instead of in-flow, so a scrollable or
          opacity-reduced ancestor (like the Activity feed's list) can't
          clip or fade it. Positioned from the anchor span's own
          getBoundingClientRect(), recomputed on every hover in case the
          page scrolled since the last time. */}
      {pos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            className={`pointer-events-none fixed z-[999] w-max max-w-[260px] rounded-lg border border-amber-700/70 bg-neutral-950 px-3 py-2 text-sm font-medium leading-snug text-amber-100 shadow-lg shadow-black/60 ${
              preview ? "flex flex-col items-center gap-2 py-2.5" : ""
            }`}
            style={{
              left: pos.centerX,
              top: pos.top,
              transform: pos.openAbove ? "translate(-50%, -100%)" : "translateX(-50%)",
            }}
          >
            {preview && resolvedSrc && !failed && (
              <span className="relative block shrink-0" style={{ width: previewSize, height: previewSize }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedSrc}
                  alt=""
                  draggable={false}
                  className={`h-full w-full border border-amber-900/70 object-cover ${shape}`}
                />
              </span>
            )}
            <span className={preview ? "text-center" : ""}>{label}</span>
            <span
              className={`absolute left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-amber-700/70 bg-neutral-950 ${
                pos.openAbove
                  ? "top-full -translate-y-1/2 border-b border-r"
                  : "bottom-full translate-y-1/2 border-l border-t"
              }`}
            />
          </div>,
          document.body
        )}
    </span>
  );
}