"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// Who's #1 on the Leaderboards (badge points, mains), shown in the top bar
// on every page (2026-12-09, "the top of the page ... just to see whos at
// the top of leaderboard"). Data: /api/leaderboards/leader.
type Leader = { id: string; name: string; class: string | null };

const CLASS_COLORS: Record<string, string> = {
  Warrior: "#C79C6E",
  Paladin: "#F58CBA",
  Hunter: "#ABD473",
  Rogue: "#FFF569",
  Priest: "#FFFFFF",
  Shaman: "#0070DE",
  Mage: "#69CCF0",
  Warlock: "#9482C9",
  Druid: "#FF7D0A",
};

export default function LeaderChip() {
  const [data, setData] = useState<{ leaders: Leader[]; points: number } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/leaderboards/leader")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d && setData(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!data?.leaders.length) return null;
  const [top, ...rest] = data.leaders;
  return (
    <Link
      href="/leaderboards"
      title={`#1 on the Leaderboards with ${data.points} badge points${rest.length ? `, tied with ${rest.map((l) => l.name).join(", ")}` : ""}`}
      className="hidden items-center gap-2 rounded-full border border-[#c9a566]/40 bg-black/30 px-3 py-1 text-sm hover:border-[#c9a566] lg:flex"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#e6c25a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 4h10v4a5 5 0 0 1-10 0V4z" />
        <path d="M7 6H4v1a3 3 0 0 0 3 3" />
        <path d="M17 6h3v1a3 3 0 0 1-3 3" />
        <path d="M12 13v4" />
        <path d="M8 20h8" />
      </svg>
      <span className="text-gray-400">#1</span>
      <span className="font-semibold" style={{ color: (top.class && CLASS_COLORS[top.class]) || "#fff" }}>
        {top.name}
      </span>
      {rest.length ? <span className="text-gray-400">+{rest.length} tied</span> : null}
      <span className="tabular-nums text-[#c9a566]">{data.points} pts</span>
    </Link>
  );
}
