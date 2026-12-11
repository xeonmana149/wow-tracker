"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import GameIcon from "./GameIcon";
import { wowIconUrl } from "../lib/icons";

// The latest big drop in the top bar (2026-12-11, "add last big drop won
// with a name here too ... with a working tooltip"): who won or looted the
// newest epic, and the item with its Wowhead tooltip. Data: /api/loot/latest.
type Drop = {
  player: string;
  playerId: string | null;
  playerClass: string | null;
  verb: "won" | "looted";
  item: { id: number | null; name: string; icon: string | null; quality: "epic" | "legendary" };
  where: string | null;
  at: string;
};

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
const QUALITY = { epic: "#a335ee", legendary: "#ff8000" };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return `${m}m ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

export default function LatestDropChip() {
  const [drop, setDrop] = useState<Drop | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/loot/latest")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setDrop(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!drop) return null;
  const color = QUALITY[drop.item.quality] ?? QUALITY.epic;
  // The Items page searched for it (2026-12-11, "it should open to this":
  // /items?q=Alanna's Embrace) - not the auction page, which is blank for
  // soulbound drops that are never listed
  const itemUrl = drop.item.id ? `/items?q=${encodeURIComponent(drop.item.name)}` : undefined;
  const who = (
    <span className="font-semibold" style={{ color: (drop.playerClass && CLASS_COLORS[drop.playerClass]) || "#fff" }}>
      {drop.player}
    </span>
  );
  return (
    <span
      className="hidden max-w-[28rem] items-center gap-2 rounded-full border border-[#a335ee]/40 bg-black/30 py-1 pl-1.5 pr-3 text-sm xl:flex"
      title={`${drop.player} ${drop.verb} ${drop.item.name}${drop.where ? ` in ${drop.where}` : ""}, ${ago(drop.at)}`}
    >
      <Script id="wowhead-tooltip-config" strategy="afterInteractive">
        {`window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false };`}
      </Script>
      <Script src="https://wow.zamimg.com/js/tooltips.js" strategy="afterInteractive" />
      <GameIcon src={drop.item.icon ? wowIconUrl(drop.item.icon) : null} label={drop.item.name} size={22} />
      <span className="min-w-0 truncate">
        {drop.playerId ? (
          <Link href={`/character/${drop.playerId}`} className="hover:underline">
            {who}
          </Link>
        ) : (
          who
        )}
        <span className="text-gray-400"> {drop.verb} </span>
        {itemUrl ? (
          // Our item page (2026-12-11, "should just take to the item page on
          // our website not wowhead"); the hover tooltip is still Wowhead's
          <Link href={itemUrl} data-wowhead={`item=${drop.item.id}&domain=forever`} className="font-semibold hover:underline" style={{ color }}>
            [{drop.item.name}]
          </Link>
        ) : (
          <span className="font-semibold" style={{ color }}>
            [{drop.item.name}]
          </span>
        )}
      </span>
      <span className="shrink-0 text-xs text-gray-500">{ago(drop.at)}</span>
    </span>
  );
}
