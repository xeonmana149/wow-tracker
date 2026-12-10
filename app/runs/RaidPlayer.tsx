"use client";

import { useEffect, useState, type ReactNode } from "react";
import LocalTime from "../LocalTime";
import GameIcon from "../GameIcon";
import { wowIconUrl } from "../../lib/icons";
import { supabase } from "../../lib/supabase";
import { fmtAmount, mmss, reportUrl } from "../../lib/raidFormat";
import type { GearItem, Ranking } from "../../lib/wclRaids";
import { loadIntoPrebis, saveLoadout, type LoadoutKind } from "../../lib/loadouts";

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

// Warcraft Logs' gear index -> the Pre-BiS card's slots (lib/bisSlots.ts)
const PREBIS_SLOT: Record<number, string> = {
  0: "Head", 1: "Neck", 2: "Shoulders", 4: "Chest", 5: "Waist", 6: "Legs", 7: "Feet", 8: "Wrists", 9: "Hands",
  10: "Ring 1", 11: "Ring 2", 12: "Trinket 1", 13: "Trinket 2", 14: "Back", 15: "Main Hand", 16: "Off Hand", 17: "Ranged / Relic",
};

// Saves a raider's gear as a named Pre-BiS or BiS loadout on one of your
// characters (2026-12-10, "make the pre-bis like loadouts ... add like a
// save as pre-bis or bis, allow a name to be set"), optionally putting it
// in use, or fills only the empty slots of the list in use. Loadouts:
// lib/loadouts.ts; the list: app/character/[id]/PreBisCard.tsx.
function CopyToPrebis({ gear, raiderClass, label }: { gear: GearItem[]; raiderClass: string; label: string }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [chars, setChars] = useState<{ id: string; name: string; class: string | null }[]>([]);
  const [charId, setCharId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<ReactNode>(null);
  const [name, setName] = useState(label.slice(0, 60));
  const [kind, setKind] = useState<LoadoutKind>("bis");

  useEffect(() => {
    let live = true;
    supabase.auth.getUser().then(async ({ data }) => {
      const uid = data.user?.id ?? null;
      if (!live) return;
      setUserId(uid);
      if (!uid) return;
      const { data: mine } = await supabase.from("characters").select("id, name, class").eq("user_id", uid).order("name");
      if (!live) return;
      const list = (mine ?? []) as { id: string; name: string; class: string | null }[];
      setChars(list);
      setCharId((list.find((c) => c.class === raiderClass) ?? list[0])?.id ?? "");
    });
    return () => {
      live = false;
    };
  }, [raiderClass]);

  if (userId === undefined) return null;
  if (!userId) return <p className="mt-3 text-xs text-gray-500">Log in to copy this gear to one of your characters&apos; Pre-BiS.</p>;
  if (!chars.length) return null;

  const charLink = (c: { id: string; name: string }, what: string) => (
    <a href={`/character/${c.id}`} className="text-blue-400 hover:underline">
      {c.name}&apos;s {what}
    </a>
  );

  async function save(use: boolean) {
    const char = chars.find((c) => c.id === charId);
    if (!char) return;
    if (use && !window.confirm(`Save "${name}" and put it in use? It replaces ${char.name}'s Pre-BiS list (save that as a loadout first to keep it).`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const items = gear
        .filter((g) => PREBIS_SLOT[g.slot])
        .map((g) => ({ slot: PREBIS_SLOT[g.slot], id: g.id, name: g.name, icon: g.icon, quality: g.quality }));
      const r = await saveLoadout({ characterId: char.id, name, kind, items, source: `${label} (Warcraft Logs)` });
      if (r.error || !r.loadout) throw new Error(r.error ?? "Couldn't save the loadout.");
      if (use) {
        const u = await loadIntoPrebis(char.id, r.loadout);
        if (u.error) throw new Error(u.error);
        setMessage(
          <>
            Saved and put {u.put} item{u.put === 1 ? "" : "s"} in {charLink(char, "Pre-BiS")}
            {u.skipped ? `. ${u.skipped} item${u.skipped === 1 ? " isn't" : "s aren't"} on the site yet and ${u.skipped === 1 ? "was" : "were"} skipped.` : "."}
          </>
        );
      } else {
        setMessage(<>Saved as a loadout on {charLink(char, "Pre-BiS card")} - load it from there.</>);
      }
    } catch (e) {
      setMessage(<span className="text-red-400">{e instanceof Error ? e.message : String(e)}</span>);
    }
    setBusy(false);
  }

  async function fillEmpty() {
    const char = chars.find((c) => c.id === charId);
    if (!char) return;
    setBusy(true);
    setMessage(null);
    try {
      const wanted = gear.filter((g) => PREBIS_SLOT[g.slot]).map((g) => ({ slot: PREBIS_SLOT[g.slot], itemId: g.id }));
      // Only items the site knows (character_prebis needs them in items)
      const { data: known, error: kErr } = await supabase.from("items").select("id").in("id", wanted.map((w) => w.itemId));
      if (kErr) throw new Error(kErr.message);
      const have = new Set((known ?? []).map((k) => k.id as number));
      const { data: existing, error: eErr } = await supabase.from("character_prebis").select("id, item_id, slot").eq("character_id", char.id);
      if (eErr) throw new Error(eErr.message);
      const rows = existing ?? [];
      const filled = new Set(rows.map((r) => r.slot));
      const seen = new Set<number>();
      const put = wanted.filter((w) => have.has(w.itemId) && !filled.has(w.slot) && !seen.has(w.itemId) && seen.add(w.itemId));
      const slots = new Set(put.map((p) => p.slot));
      const ids = new Set(put.map((p) => p.itemId));
      // The same items listed in another slot move
      const gone = rows.filter((r) => slots.has(r.slot) || ids.has(r.item_id));
      if (gone.length) {
        const { error } = await supabase.from("character_prebis").delete().in("id", gone.map((r) => r.id));
        if (error) throw new Error(error.message);
      }
      if (put.length) {
        const { error } = await supabase
          .from("character_prebis")
          .insert(put.map((p) => ({ character_id: char.id, user_id: userId, item_id: p.itemId, slot: p.slot })));
        if (error) throw new Error(error.message);
      }
      const missing = wanted.filter((w) => !have.has(w.itemId)).length;
      setMessage(
        <>
          {put.length ? `Copied ${put.length} item${put.length === 1 ? "" : "s"} to ` : "Nothing to copy to "}
          <a href={`/character/${char.id}`} className="text-blue-400 hover:underline">
            {char.name}&apos;s Pre-BiS
          </a>
          {put.length < wanted.length - missing ? " (slots already picked were left alone)" : ""}
          {missing ? `. ${missing} item${missing === 1 ? " isn't" : "s aren't"} on the site yet and ${missing === 1 ? "was" : "were"} skipped.` : "."}
        </>
      );
    } catch (e) {
      setMessage(<span className="text-red-400">{e instanceof Error ? e.message : String(e)}</span>);
    }
    setBusy(false);
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded bg-neutral-900/70 p-2 text-xs">
      <span className="text-gray-400">Save this gear for</span>
      <select value={charId} onChange={(e) => setCharId(e.target.value)} aria-label="Your character" className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1">
        {chars.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.class ? ` (${c.class})` : ""}
          </option>
        ))}
      </select>
      <select value={kind} onChange={(e) => setKind(e.target.value as LoadoutKind)} aria-label="Loadout kind" className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1">
        <option value="bis">as BiS</option>
        <option value="prebis">as Pre-BiS</option>
      </select>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
        aria-label="Loadout name"
        placeholder="Loadout name"
        className="min-w-[12rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
      />
      <span className="flex basis-full flex-wrap gap-2">
        <button type="button" disabled={busy || !name.trim()} onClick={() => save(false)} className="rounded bg-green-700 px-2 py-1 text-white disabled:opacity-50">
          Save loadout
        </button>
        <button type="button" disabled={busy || !name.trim()} onClick={() => save(true)} className="rounded bg-blue-600 px-2 py-1 text-white disabled:opacity-50">
          Save and use
        </button>
        <button type="button" disabled={busy} onClick={fillEmpty} className="rounded bg-neutral-700 px-2 py-1 text-white disabled:opacity-50" title="Put these items only in the empty slots of the list in use">
          Fill empty slots
        </button>
      </span>
      {message ? <p className="basis-full text-gray-300">{message}</p> : null}
    </div>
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
        {r.gear?.length ? <CopyToPrebis gear={r.gear} raiderClass={r.cls} label={`${r.name} ${r.spec}${boss ? ` (${boss})` : ""}`} /> : null}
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
