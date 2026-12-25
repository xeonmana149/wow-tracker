"use client";

import { useEffect, useState } from "react";
import FloatingTip from "../../FloatingTip";
import type { Derived } from "../../../lib/derivedStats";
import { NO_MANA, statTip } from "../../../lib/statInfo";
import { supabase } from "../../../lib/supabase";
import {
  STAT_GROUPS,
  ALL_KEYS,
  START_VALUES,
  SIGNED_KEYS,
  type StatDef,
} from "../../../lib/stats";

type StatRow = { stat: string; value: number };
type Group = { title: string; stats: StatDef[] };

// Always worked out from gear and talents, so it isn't in the edit form
const SPELL_HIT: StatDef = { label: "Spell hit", keys: ["spell_hit"], suffix: "%" };

export default function StatsCard({
  characterId,
  ownerId,
  stats,
  derived,
  cls,
  race,
  level,
}: {
  characterId: string;
  ownerId: string | null;
  stats: StatRow[];
  derived: Derived | null;
  cls: string | null;
  race: string | null;
  level: number;
}) {
  const [isOwner, setIsOwner] = useState(false);
  const [hasData, setHasData] = useState(stats.length > 0);
  const [values, setValues] = useState<Record<string, number>>(() => {
    const start = { ...START_VALUES };
    // Defense and hit aren't readable in game; worked out from gear and
    // talents (lib/derivedStats) unless typed in by hand
    if (derived?.hasGear) {
      const typed = new Set(stats.map((r) => r.stat));
      const bossDef = (level + 3) * 5;
      const skill = derived.weaponSkill ?? level * 5;
      if (!typed.has("defense")) start.defense = derived.defense;
      if (!typed.has("hit_equal")) start.hit_equal = derived.hit;
      if (!typed.has("hit_boss")) start.hit_boss = Math.round((derived.hit - (bossDef - skill > 10 ? 1 : 0)) * 10) / 10;
    }
    for (const r of stats) start[r.stat] = Number(r.value);
    start.spell_hit = derived?.spellHit ?? 0;
    return start;
  });
  const [hover, setHover] = useState<{ key: string; x: number; y: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setIsOwner(!!ownerId && data.user?.id === ownerId);
    });
  }, [ownerId]);

  function startEditing() {
    const d: Record<string, string> = {};
    for (const k of ALL_KEYS) d[k] = String(values[k]);
    setDraft(d);
    setMessage("");
    setEditing(true);
  }

  async function handleSave() {
    const next: Record<string, number> = {};
    for (const k of ALL_KEYS) {
      const n = Number(draft[k]);
      next[k] = Number.isFinite(n) && (SIGNED_KEYS.has(k) || n >= 0) ? n : 0;
    }

    if (next.main_hand_max < next.main_hand_min) {
      setMessage("Main Hand max damage can't be lower than the min.");
      return;
    }

    setMessage("Saving...");

    const rows = ALL_KEYS.map((k) => ({
      character_id: characterId,
      stat: k,
      value: next[k],
    }));

    const { error } = await supabase
      .from("character_stats")
      .upsert(rows, { onConflict: "character_id,stat" });

    if (error) {
      setMessage(error.message);
    } else {
      setValues({ ...values, ...next });
      setHasData(true);
      setMessage("");
      setEditing(false);
    }
  }

  // The addon pulls some of these straight off WoW's own API (crit chance,
  // dodge, resistances, etc.), which routinely comes back as something like
  // 5.4930000000000003 due to floating point - round to 1 decimal place for
  // display, and drop the decimal entirely when it's a whole number so
  // plain stats like Strength still just show "142".
  function roundStat(n: number): string {
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function show(def: StatDef) {
    if (def.keys.length === 2) {
      return `${roundStat(values[def.keys[0]])} - ${roundStat(values[def.keys[1]])}`;
    }
    return `${roundStat(values[def.keys[0]])}${def.suffix ?? ""}`;
  }

  function tipKey(def: StatDef) {
    return def.keys.length === 2 ? "main_hand" : def.keys[0];
  }

  function renderRow(def: StatDef) {
    const key = tipKey(def);
    return (
      <div
        key={def.label}
        onMouseEnter={(e) => !editing && setHover({ key, x: e.clientX, y: e.clientY })}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => !editing && setHover((h) => (h?.key === key ? null : { key, x: e.clientX, y: e.clientY }))}
        className={`flex items-center justify-between gap-3 px-3 py-1.5 text-sm odd:bg-neutral-900/70 ${editing ? "" : "cursor-help hover:bg-amber-900/20"}`}
      >
        <span className="text-amber-400">{def.label}:</span>

        {editing ? (
          <span className="flex items-center gap-1">
            {def.keys.map((k, i) => (
              <span key={k} className="flex items-center gap-1">
                {i > 0 && <span className="text-gray-400">-</span>}
                <input
                  type="number"
                  min={SIGNED_KEYS.has(k) ? undefined : 0}
                  step="any"
                  value={draft[k] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                  aria-label={`${def.label}${
                    def.keys.length === 2 ? (i === 0 ? " min" : " max") : ""
                  }`}
                  className={`rounded bg-white p-1 text-right text-black ${
                    def.keys.length === 2 ? "w-16" : "w-24"
                  }`}
                />
              </span>
            ))}
            {def.suffix && <span className="text-gray-400">{def.suffix}</span>}
          </span>
        ) : (
          <span className="text-white">{show(def)}</span>
        )}
      </div>
    );
  }

  function renderGroup(group: Group) {
    return (
      <div key={group.title} className="flex flex-col gap-1">
        <h3 className="stat-group-header py-1.5 text-center text-sm font-bold">{group.title}</h3>
        {group.stats.map(renderRow)}
        {group.title === "Weapons" && !editing && derived?.hasGear && !NO_MANA.has(cls ?? "") && renderRow(SPELL_HIT)}
      </div>
    );
  }

  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Stats</h2>
        {isOwner && !editing && (
          <button
            onClick={startEditing}
            className="rounded bg-blue-600 px-3 py-1 text-sm text-white"
          >
            Edit stats
          </button>
        )}
      </div>

      {isOwner && !hasData && !editing && (
        <p className="mt-2 text-sm text-gray-400">
          No stats entered yet. Click Edit stats and copy the numbers from your
          in-game character panel.
        </p>
      )}

      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4">
          {STAT_GROUPS.slice(0, 3).map(renderGroup)}
        </div>
        <div className="flex flex-col gap-4">
          {STAT_GROUPS.slice(3).map(renderGroup)}
        </div>
      </div>

      {editing && (
        <>
          <p className="mt-3 text-xs text-gray-500">
            For Hit, use the numbers from the tooltip of the weapon skill for the weapon
            you use. They can be negative.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={handleSave}
              className="rounded bg-blue-600 px-4 py-2 text-white"
            >
              Save stats
            </button>
            <button
              onClick={() => setEditing(false)}
              className="rounded bg-neutral-700 px-4 py-2 text-white"
            >
              Cancel
            </button>
          </div>
        </>
      )}

      {message && <p className="mt-3 text-sm text-red-400">{message}</p>}

      {hover && !editing && <StatTipBox tip={statTip(hover.key, { cls, race, level, v: values, d: derived })} at={hover} />}
    </section>
  );
}

function StatTipBox({ tip, at }: { tip: ReturnType<typeof statTip>; at: { x: number; y: number } }) {
  if (!tip) return null;
  return (
    <FloatingTip start={at}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-bold text-amber-300">{tip.title}</p>
        {tip.value && <p className="text-sm text-white">{tip.value}</p>}
      </div>
      <p className="mt-1 text-sm text-gray-300">{tip.about}</p>
      {tip.rows && tip.rows.length > 0 && (
        <div className="mt-2 flex flex-col gap-0.5 text-sm">
          {tip.rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-3">
              <span className="text-gray-400">{r.label}</span>
              <span className="text-green-300">{r.value}</span>
            </div>
          ))}
        </div>
      )}
      {tip.sources && tip.sources.items.length > 0 && (
        <div className="mt-2 border-t border-neutral-700 pt-2 text-sm">
          <p className="text-xs uppercase tracking-wide text-gray-500">{tip.sources.heading}</p>
          {tip.sources.items.map((s, i) => (
            <div key={i} className="flex justify-between gap-3">
              <span className="text-gray-300">{s.from}</span>
              <span className="text-white">
                +{s.amount}
                {tip.sources!.unit ?? ""}
              </span>
            </div>
          ))}
        </div>
      )}
      {tip.note && <p className="mt-2 text-xs text-gray-500">{tip.note}</p>}
    </FloatingTip>
  );
}
