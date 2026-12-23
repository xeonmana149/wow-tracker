"use client";

import { useState, type ReactNode } from "react";
import type { AccountAchievementKind } from "../../lib/accountAchievements";
import { logActivity } from "../../lib/activityLog";
import type { BadgeIconOverrides } from "../../lib/badgeIconOverrides";
import { PROFESSION_ICONS } from "../../lib/icons";
import { LEGACY_CAP } from "../../lib/legacy";
import { SUPPLIED_BY } from "../../lib/professions";
import { supabase } from "../../lib/supabase";
import AccountBadges from "../AccountBadges";
import type { CardCharacter } from "../CharacterCard";
import GameIcon from "../GameIcon";

const PRIMARY = ["Alchemy", "Blacksmithing", "Enchanting", "Engineering", "Herbalism", "Leatherworking", "Mining", "Skinning", "Tailoring"];

const Fold = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <details className="rounded-lg border border-neutral-700 bg-neutral-900/85">
    <summary className="cursor-pointer p-4 font-semibold">
      {title} <span className="font-normal text-gray-400">{note}</span>
    </summary>
    <div className="px-4 pb-4">{children}</div>
  </details>
);

// What's true of the whole account and rarely changes, folded away
export default function Account({ userId, characters, legacy, onLegacy, badges, iconOverrides }: {
  userId: string;
  characters: CardCharacter[];
  legacy: number;
  onLegacy: (n: number) => void;
  badges: AccountAchievementKind[];
  iconOverrides: BadgeIconOverrides;
}) {
  // Best skill for each profession across every character on the account
  const best: Record<string, { skill: number; character: string }> = {};
  for (const c of characters)
    for (const p of c.character_professions ?? [])
      if (!best[p.profession] || p.skill > best[p.profession].skill) best[p.profession] = { skill: p.skill, character: c.name };
  const covered = PRIMARY.filter((p) => best[p]).length;
  // Not deduped: two characters both knowing a recipe count as 2
  const recipes = characters.reduce((n, c) => n + (c.character_professions ?? []).reduce((m, p) => m + (Array.isArray(p.recipes) ? p.recipes.length : 0), 0), 0);

  return (
    <div className="mt-6 flex flex-col gap-3">
      <Fold title="Professions" note={`${covered} of ${PRIMARY.length} covered, ${recipes.toLocaleString("en-US")} recipes known`}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {PRIMARY.map((profession) => {
            const found = best[profession];
            const supplier = SUPPLIED_BY[profession];
            const unsupplied = found && supplier && !best[supplier];
            return (
              <li key={profession} className="flex items-center gap-3 rounded bg-neutral-800 p-3 text-sm">
                <GameIcon name={PROFESSION_ICONS[profession]} label={profession} size={28} />
                <span className="min-w-0 flex-1">
                  <b>{profession}</b>
                  {unsupplied && <span className="block text-xs text-amber-300">Nobody on your account has {supplier} to supply it</span>}
                </span>
                <span className={found ? "text-gray-300" : "text-red-300"}>{found ? `${found.skill}, ${found.character}` : "Missing"}</span>
              </li>
            );
          })}
        </ul>
      </Fold>
      <Fold title="Account badges" note={String(badges.length)}>
        {badges.length ? <AccountBadges kinds={badges} size="md" iconOverrides={iconOverrides} /> : <p className="text-sm text-gray-400">None yet.</p>}
      </Fold>
      <Fold title="Legacy points" note={`${legacy} of ${LEGACY_CAP}`}>
        <LegacyPoints key={legacy} userId={userId} legacy={legacy} onLegacy={onLegacy} />
      </Fold>
    </div>
  );
}

function LegacyPoints({ userId, legacy, onLegacy }: { userId: string; legacy: number; onLegacy: (n: number) => void }) {
  const [draft, setDraft] = useState(String(legacy));
  const [message, setMessage] = useState("");
  async function save() {
    const points = Math.min(LEGACY_CAP, Math.max(0, Math.round(Number(draft) || 0)));
    const { error } = await supabase.from("profiles").update({ legacy_points: points }).eq("id", userId);
    if (error) {
      setMessage(error.message);
      return;
    }
    // Legacy points are the account's, so the post has no character. Never
    // stops the points being saved.
    if (points > legacy) {
      const label = `Reached ${points} Legacy point${points === 1 ? "" : "s"}`;
      try {
        await supabase.from("activity_events").insert({ user_id: userId, kind: "legacy_point", message: label });
        await logActivity(supabase, { userId, kind: "legacy_point", label });
      } catch {
        // ignored on purpose
      }
    }
    setMessage("");
    onLegacy(points);
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="flex items-center gap-2">
        Points
        <input type="number" min={0} max={LEGACY_CAP} value={draft} onChange={(e) => setDraft(e.target.value)} className="w-20 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100" />
      </label>
      <button className="rounded border border-amber-600/70 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/10">Save</button>
      {message && <p className="text-red-400">{message}</p>}
    </form>
  );
}
