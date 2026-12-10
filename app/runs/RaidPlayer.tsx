"use client";

import { useState, type ReactNode } from "react";
import LocalTime from "../LocalTime";
import GameIcon from "../GameIcon";
import { wowIconUrl } from "../../lib/icons";
import { fmtAmount, mmss, reportUrl } from "../../lib/raidFormat";
import type { GearItem, Ranking } from "../../lib/wclRaids";

// Raids board pieces shared by the server board and the name dropdowns
// (2026-12-10, "the dropdown for gear and talent tree works from here just
// by clicking on their name"). Talents aren't shown: Warcraft Logs only
// gives Forever's own talent ids, which nothing public maps to talents, so
// the kill's link opens them on Warcraft Logs.

const QUALITY: Record<string, string> = {
  poor: "#9d9d9d",
  common: "#ffffff",
  uncommon: "#1eff00",
  rare: "#0070dd",
  epic: "#a335ee",
  legendary: "#ff8000",
  artifact: "#e6cc80",
};
const SLOT_NAMES = ["Head", "Neck", "Shoulders", "Shirt", "Chest", "Waist", "Legs", "Feet", "Wrists", "Hands", "Ring", "Ring", "Trinket", "Trinket", "Back", "Main Hand", "Off Hand", "Ranged / Relic", "Tabard"];

export function GearList({ gear }: { gear: GearItem[] | undefined }) {
  if (!gear?.length) return <p className="text-sm text-gray-500">No gear in this log.</p>;
  return (
    <ul className="space-y-0.5 text-[13px]">
      {gear.map((g) => (
        <li key={`${g.slot}-${g.id}`} className="flex items-center gap-2">
          <GameIcon src={g.icon ? wowIconUrl(g.icon) : null} label={SLOT_NAMES[g.slot] ?? "Item"} size={18} />
          <a href={`https://www.wowhead.com/forever/item=${g.id}`} target="_blank" rel="noreferrer" className="truncate hover:underline" style={{ color: QUALITY[g.quality] ?? "#fff" }}>
            {g.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

// The open part of a player's dropdown: who, the kill, their gear
export function KillPanel({ r, unit, boss, color }: { r: Ranking; unit: string; boss?: string; color: string }) {
  return (
    <div className="grid gap-4 px-4 pb-3 pt-2 md:grid-cols-[1fr_20rem]">
      <div className="text-sm text-gray-300">
        <p>
          <span className="font-semibold" style={{ color }}>
            {r.spec} {r.cls}
          </span>
          <span className="text-gray-400">
            {" "}
            - {r.guild ? `${r.guild} - ` : ""}
            {r.server} ({r.region})
          </span>
        </p>
        <p className="mt-1">
          {fmtAmount(r.amount)} {unit} over {mmss(r.duration)}
          {boss ? ` on ${boss}` : ""},{" "}
          <LocalTime iso={new Date(r.startTime).toISOString()} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />
        </p>
        <a href={reportUrl(r)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-blue-400 hover:underline">
          Open the log on Warcraft Logs (talents and more)
        </a>
      </div>
      <div>
        <h4 className="mb-1 text-lg font-semibold">Gear</h4>
        <GearList gear={r.gear} />
      </div>
    </div>
  );
}

// A list row whose name opens that player's kill and gear, fetched when
// first opened (from the boss's cached top 100)
export function PlayerRow({
  children,
  query,
  unit,
  color,
}: {
  children: ReactNode; // the row's contents; the name inside is the button
  query: { enc: number; role: string; name: string; server: string; region: string };
  unit: string;
  color: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "error" | (Ranking & { boss: string })>("idle");
  const toggle = () => {
    setOpen((o) => !o);
    if (state === "idle" || state === "error") {
      setState("loading");
      fetch(`/api/raids/player?${new URLSearchParams({ ...query, enc: String(query.enc) })}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((k) => setState(k))
        .catch(() => setState("error"));
    }
  };
  return (
    <li className="border-t border-neutral-800 odd:bg-black/20">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-white/5">
        {children}
        <span className={`text-xs text-gray-500 transition ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open ? (
        typeof state === "object" ? (
          <KillPanel r={state} unit={unit} boss={state.boss} color={color} />
        ) : (
          <p className="px-4 pb-3 pt-1 text-sm text-gray-500">{state === "error" ? "Couldn't load this kill from Warcraft Logs." : "Loading…"}</p>
        )
      ) : null}
    </li>
  );
}
