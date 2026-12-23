"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  type ClassData,
  type Ranks,
  type Talent,
  type Tree,
  availability,
  canLearn,
  canUnlearn,
  descFor,
  keyOf,
  rankOf,
  treePoints,
} from "../../lib/talents";

const TILE = 46;
const GAP_X = 14;
const GAP_Y = 18;

// Just a tint behind each tree, since we don't have the game's artwork
const PANEL_BG = [
  "linear-gradient(180deg, rgba(133, 90, 20, 0.35), rgba(12, 12, 12, 0.95) 70%)",
  "linear-gradient(180deg, rgba(40, 90, 140, 0.35), rgba(12, 12, 12, 0.95) 70%)",
  "linear-gradient(180deg, rgba(110, 60, 140, 0.35), rgba(12, 12, 12, 0.95) 70%)",
];

function initials(name: string) {
  return name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function TalentIcon({ icon, name, gray }: { icon: string; name: string; gray: boolean }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className={`flex h-full w-full items-center justify-center bg-neutral-800 text-sm font-bold ${
          gray ? "text-gray-500" : "text-amber-200"
        }`}
      >
        {initials(name)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/talent-icons/${icon}.jpg`}
      alt={name}
      draggable={false}
      onError={() => setFailed(true)}
      className={`h-full w-full object-cover ${gray ? "opacity-40 grayscale" : ""}`}
    />
  );
}

// A box that follows the mouse, and flips to the other side near the screen edges
function FloatingTip({
  start,
  children,
}: {
  start: { x: number; y: number };
  children: ReactNode;
}) {
  const [pos, setPos] = useState(start);

  useEffect(() => {
    function onMove(e: globalThis.MouseEvent) {
      setPos({ x: e.clientX, y: e.clientY });
    }
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  const style: CSSProperties = {};
  if (pos.x > window.innerWidth - 380) style.right = window.innerWidth - pos.x + 16;
  else style.left = pos.x + 16;
  if (pos.y > window.innerHeight - 340) style.bottom = window.innerHeight - pos.y + 16;
  else style.top = pos.y + 16;

  return (
    <div
      className="pointer-events-none fixed z-50 w-[340px] max-w-[90vw] rounded-md border border-neutral-400 bg-black/95 p-3 shadow-xl"
      style={style}
    >
      {children}
    </div>
  );
}

// The three talent trees, for a character's planner and for shared builds
export default function TalentTrees({
  data,
  ranks,
  locked,
  left,
  canEdit,
  removing,
  idPrefix,
  onChange,
  onRefused,
}: {
  data: ClassData;
  ranks: Ranks;
  locked: Ranks; // points that can't be taken back
  left: number;
  canEdit: boolean;
  removing: boolean; // a click takes a point away
  idPrefix: string; // more than one set of trees can be on the page
  onChange: (ranks: Ranks) => void;
  onRefused: (reason: string) => void;
}) {
  const [hover, setHover] = useState<{ tree: string; talent: string; x: number; y: number } | null>(null);

  // Grid size, based on the biggest tree
  const allTalents = data.trees.flatMap((t) => t.talents);
  const rowCount = Math.max(...allTalents.map((t) => t.row));
  const colCount = Math.max(4, ...allTalents.map((t) => t.col));
  const gridW = colCount * TILE + (colCount - 1) * GAP_X;
  const gridH = rowCount * TILE + (rowCount - 1) * GAP_Y;
  const cx = (col: number) => (col - 1) * (TILE + GAP_X) + TILE / 2;
  const cy = (row: number) => (row - 1) * (TILE + GAP_Y) + TILE / 2;

  function learn(tree: Tree, talent: Talent) {
    if (!canEdit) return;
    const check = canLearn(tree, talent, ranks, left);
    if (!check.ok) return onRefused(check.reason);
    onChange({ ...ranks, [keyOf(tree, talent)]: rankOf(ranks, tree, talent) + 1 });
  }

  function unlearn(tree: Tree, talent: Talent) {
    if (!canEdit) return;
    const check = canUnlearn(tree, talent, ranks, locked);
    if (!check.ok) return onRefused(check.reason);
    const key = keyOf(tree, talent);
    const next = { ...ranks };
    const rank = (next[key] ?? 0) - 1;
    if (rank <= 0) delete next[key];
    else next[key] = rank;
    onChange(next);
  }

  // What the tooltip shows
  const hTree = hover ? data.trees.find((t) => t.name === hover.tree) : undefined;
  const hTalent = hTree?.talents.find((t) => t.name === hover?.talent);
  const hRank = hTree && hTalent ? rankOf(ranks, hTree, hTalent) : 0;
  const hLock = hTree && hTalent ? availability(hTree, hTalent, ranks) : null;
  const hShown = hTalent ? descFor(hTalent, Math.max(1, hRank)) : null;
  const hNext =
    hTalent && hRank > 0 && hRank < hTalent.max ? descFor(hTalent, hRank + 1) : null;
  const hCanLearn = hTree && hTalent ? canLearn(hTree, hTalent, ranks, left).ok : false;
  const hCanUnlearn = hTree && hTalent ? canUnlearn(hTree, hTalent, ranks, locked).ok : false;

  return (
    <>
        <div className="mt-4 flex flex-col gap-3 xl:flex-row">
          {data.trees.map((tree, ti) => (
            <section
              key={tree.name}
              className="flex-1 overflow-x-auto rounded border border-neutral-800 p-3"
              style={{ background: PANEL_BG[ti % PANEL_BG.length] }}
            >
              <header className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0">
                  <div className="h-full w-full overflow-hidden rounded-full border-2 border-amber-700">
                    <TalentIcon icon={tree.icon} name={tree.name} gray={false} />
                  </div>
                  <span className="absolute -bottom-1 -right-1 rounded border border-amber-700 bg-neutral-900 px-1.5 text-xs font-bold text-amber-300">
                    {treePoints(tree, ranks)}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-amber-50">{tree.name}</h2>
              </header>

              <div className="relative mx-auto mt-5" style={{ width: gridW, height: gridH }}>
                <svg
                  className="pointer-events-none absolute inset-0"
                  width={gridW}
                  height={gridH}
                >
                  <defs>
                    <marker
                      id={`arrow-on-${idPrefix}-${ti}`}
                      markerWidth="10"
                      markerHeight="10"
                      refX="8"
                      refY="5"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path d="M0,0 L10,5 L0,10 z" fill="#d4a72c" />
                    </marker>
                    <marker
                      id={`arrow-off-${idPrefix}-${ti}`}
                      markerWidth="10"
                      markerHeight="10"
                      refX="8"
                      refY="5"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path d="M0,0 L10,5 L0,10 z" fill="#6b7280" />
                    </marker>
                  </defs>

                  {tree.talents.map((talent) => {
                    if (!talent.req) return null;
                    const from = tree.talents.find((t) => t.name === talent.req);
                    if (!from) return null;

                    const dx = cx(talent.col) - cx(from.col);
                    const dy = cy(talent.row) - cy(from.row);
                    const len = Math.hypot(dx, dy);
                    const pad = TILE / 2 + 3;
                    if (len <= pad * 2) return null;

                    const ux = dx / len;
                    const uy = dy / len;
                    const on = rankOf(ranks, tree, from) >= from.max;

                    return (
                      <line
                        key={talent.name}
                        x1={cx(from.col) + ux * pad}
                        y1={cy(from.row) + uy * pad}
                        x2={cx(talent.col) - ux * pad}
                        y2={cy(talent.row) - uy * pad}
                        stroke={on ? "#d4a72c" : "#6b7280"}
                        strokeWidth={3}
                        markerEnd={`url(#arrow-${on ? "on" : "off"}-${idPrefix}-${ti})`}
                      />
                    );
                  })}
                </svg>

                {tree.talents.map((talent) => {
                  const rank = rankOf(ranks, tree, talent);
                  const open = availability(tree, talent, ranks).ok;
                  const learnable = open && rank < talent.max && left > 0;
                  const status =
                    rank >= talent.max
                      ? "maxed"
                      : rank > 0
                      ? "partial"
                      : learnable
                      ? "open"
                      : "locked";

                  const border = {
                    maxed: "border-yellow-400",
                    partial: "border-green-500",
                    open: "border-neutral-200",
                    locked: "border-neutral-700",
                  }[status];

                  const badge = status === "maxed" ? "text-yellow-300" : "text-green-400";

                  return (
                    <button
                      key={talent.name}
                      type="button"
                      aria-label={`${talent.name}, rank ${rank} of ${talent.max}`}
                      onMouseEnter={(e) =>
                        setHover({
                          tree: tree.name,
                          talent: talent.name,
                          x: e.clientX,
                          y: e.clientY,
                        })
                      }
                      onMouseLeave={() => setHover(null)}
                      onClick={(e) => (removing || e.shiftKey ? unlearn(tree, talent) : learn(tree, talent))}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        unlearn(tree, talent);
                      }}
                      className={`absolute overflow-hidden rounded-md border-2 bg-neutral-900 ${border}`}
                      style={{
                        width: TILE,
                        height: TILE,
                        left: (talent.col - 1) * (TILE + GAP_X),
                        top: (talent.row - 1) * (TILE + GAP_Y),
                      }}
                    >
                      <TalentIcon
                        icon={talent.icon}
                        name={talent.name}
                        gray={status === "locked"}
                      />
                      {(rank > 0 || status === "open") && (
                        <span
                          className={`absolute bottom-0 right-0.5 text-sm font-bold [text-shadow:0_0_3px_#000,0_0_3px_#000] ${badge}`}
                        >
                          {rank}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

      {hover && hTree && hTalent && (
        <FloatingTip start={{ x: hover.x, y: hover.y }}>
          <div className="text-base font-bold text-white">{hTalent.name}</div>
          <div className="text-sm text-white">
            Rank {hRank}/{hTalent.max}
          </div>
          <div className="mt-2 text-sm text-white">{hTalent.passive ? "Passive" : "Active"}</div>
          {hTalent.cost && <div className="text-sm text-white">{hTalent.cost}</div>}

          {hShown && (
            <p className="mt-1 whitespace-pre-line text-sm text-[#ffd100]">{hShown.text}</p>
          )}
          {hShown && !hShown.exact && (
            <p className="text-xs italic text-gray-400">
              Rank {Math.max(1, hRank)} isn&apos;t recorded yet, showing rank {hShown.shownRank}.
            </p>
          )}

          {hNext && (
            <>
              <div className="mt-3 text-sm text-white">Next rank:</div>
              <p className="whitespace-pre-line text-sm text-[#ffd100]">{hNext.text}</p>
              {!hNext.exact && (
                <p className="text-xs italic text-gray-400">
                  Rank {hRank + 1} isn&apos;t recorded yet, showing rank {hNext.shownRank}.
                </p>
              )}
            </>
          )}

          {hLock && !hLock.ok && <p className="mt-3 text-sm text-red-500">{hLock.reason}</p>}
          {hTalent.reqText && <p className="mt-1 text-sm text-red-500">{hTalent.reqText}</p>}

          {hTalent.isNew && <p className="mt-2 text-xs text-emerald-400">New in Forever</p>}
          {!hTalent.complete && (
            <p className="mt-1 text-xs text-gray-500">
              Some ranks haven&apos;t been confirmed from the beta client yet.
            </p>
          )}

          {canEdit && hCanLearn && <p className="mt-2 text-sm text-green-400">{removing ? "Switch to Add points to learn" : "Click to learn"}</p>}
          {canEdit && hCanUnlearn && (
            <p className="text-xs text-gray-400">{removing ? "Click to unlearn" : "Right-click to unlearn"}</p>
          )}
        </FloatingTip>
      )}
    </>
  );
}
