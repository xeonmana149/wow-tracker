"use client";

import { MAX_LEVEL } from "../lib/progress";
import Link from "next/link";
import { PRIMARY_PROFESSIONS, PROFESSION_ICONS, RACE_ICONS, classIcon, characterAvatarUrl } from "../lib/icons";
import { localBadgeIconSrc } from "../lib/badgeFrames";
import GameIcon from "./GameIcon";
import { CharacterFrame, CharacterName, GearScoreText } from "./Look";
import TierFramedIcon from "./TierFramedIcon";
import BadgePlaceholder from "./BadgePlaceholder";
import {
  ACHIEVEMENT_BADGES,
  RING_TIER_BADGES,
  TIERED_LOCAL_ICONS,
  FLAT_LOCAL_ICONS,
  GOLD_TIER_LABEL,
  characterTypeStyle,
  sortedAchievementsForDisplay,
  type AchievementKind,
  type CardCharacter,
} from "./CharacterCard";
import type { TieredAchievementKind } from "../lib/achievements";

// The game's own class-name colors, used for the ring around each
// character's portrait icon here, and names on the dashboard.
export const CLASS_COLORS: Record<string, string> = {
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

function ChevronRight() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-gray-500"
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

// A single wide row per character - portrait, name/type/level/guild,
// profession + achievement icons, a level progress bar, and a chevron to
// open the full character page. Compact alternative to the full
// CharacterCard grid, for places (like the Dashboard) where scanning a
// longer character list at a glance matters more than seeing every detail
// inline - talents, gear and wishlist are a click away on the character's
// own page either way.
//
// 2026-09-25: badge rendering rewritten to go through the same
// RING_TIER_BADGES/TIERED_LOCAL_ICONS/FLAT_LOCAL_ICONS lookups CharacterCard
// uses, instead of a hand-written gold/epic_gear/recipes-only check - this
// row was quietly missing every batch-2 tiered badge (boss kills, gold
// earned from auctions, etc.) before, since nothing here knew they existed.
export default function CharacterRow({ c }: { c: CardCharacter }) {
  const typeStyle = characterTypeStyle(c.character_type);

  // Same "show the real date" override CharacterCard uses for the
  // character_created achievement's tooltip (2026-09-25) - the achievements
  // table doesn't carry that text, c.created_at already has it.
  const createdLabel = c.created_at
    ? new Date(c.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : null;

  // Live XP within the CURRENT level, from the addon (v1.5.0+) via
  // UnitXP/UnitXPMax. xp_max comes back 0 at the level cap (no bar left to
  // fill) and on anything that hasn't synced since this was added - rather
  // than fake a number for either case, the row just says so plainly.
  const hasLiveXp = typeof c.xp === "number" && typeof c.xp_max === "number" && c.xp_max > 0;
  const xp = c.xp ?? 0;
  const xpMax = c.xp_max ?? 0;
  const percent = hasLiveXp ? Math.min(100, Math.round((xp / xpMax) * 100)) : 0;
  const remaining = hasLiveXp ? Math.max(0, xpMax - xp) : 0;
  // At the cap the game still reports a bar that can't fill
  const maxed = c.level >= MAX_LEVEL;
  const barText = hasLiveXp ? `${remaining.toLocaleString()} XP to go` : "No XP data yet";

  const professions = (c.character_professions ?? [])
    .filter((p) => PRIMARY_PROFESSIONS.includes(p.profession))
    .sort((a, b) => b.skill - a.skill);

  return (
    <Link
      href={`/character/${c.id}`}
      className="character-card flex items-center gap-3 rounded-lg border-l-4 bg-neutral-800 p-3"
      style={{ borderLeftColor: typeStyle.border }}
    >
      <CharacterFrame id={c.id} ring={CLASS_COLORS[c.class] ?? "#6b7280"}>
        <GameIcon src={characterAvatarUrl(c.id)} name={classIcon(c.class)} label={c.class} size={52} round />
      </CharacterFrame>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-white"><CharacterName id={c.id} name={c.name} /></span>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${typeStyle.pill}`}>
            {c.character_type}
          </span>
        </div>

        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-400">
          <GameIcon name={RACE_ICONS[c.race]} label={c.race} size={16} round />
          <span>
            Level {c.level} {c.race} {c.class}
            <GearScoreText id={c.id} before=" · " />
          </span>
        </div>

        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-3 text-xs text-gray-500">
          <span>{c.guild ? `<${c.guild}>` : "No guild"}</span>

          {professions.length > 0 && (
            <span className="flex items-center gap-1">
              {professions.map((p) => (
                <GameIcon
                  key={p.profession}
                  name={PROFESSION_ICONS[p.profession]}
                  label={p.profession}
                  size={16}
                />
              ))}
            </span>
          )}

          {(c.achievements ?? []).length > 0 && (
            // min-w-0 lets this flex child actually shrink to the row's
            // available width instead of forcing the row wider forever (the
            // classic flexbox-overflow trap - a flex item ignores its
            // sibling's space and keeps its full content width unless told
            // it's allowed to shrink below that). overflow-x-auto then
            // gives it its own horizontal scrollbar once a character has
            // more badges than fit, instead of spilling across whatever
            // sits to the row's right (2026-10-03, "character achievements
            // endlessly scroll over all the other text").
            <span className="flex min-w-0 max-w-full shrink items-center gap-1 overflow-x-auto">
              {sortedAchievementsForDisplay(c.achievements ?? []).map((a) => {
                if (a.kind === "gold" && a.tier) {
                  const localIcon = TIERED_LOCAL_ICONS.gold;
                  if (!localIcon) return null;
                  return (
                    <TierFramedIcon key="gold" icon={localIcon} tier={a.tier} label={GOLD_TIER_LABEL[a.tier]} size={28} />
                  );
                }
                const ringBadge = RING_TIER_BADGES[a.kind as TieredAchievementKind];
                if (ringBadge && a.tier) {
                  const meta = ringBadge[a.tier];
                  const localIcon = TIERED_LOCAL_ICONS[a.kind as TieredAchievementKind];
                  if (localIcon) {
                    return <TierFramedIcon key={a.kind} icon={localIcon} tier={a.tier} label={meta.label} size={28} />;
                  }
                  return <BadgePlaceholder key={a.kind} tier={a.tier} label={meta.label} size={28} round />;
                }
                const badge = ACHIEVEMENT_BADGES[a.kind as AchievementKind];
                if (!badge) return null;
                const label =
                  a.kind === "character_created" && createdLabel ? `Created ${createdLabel}` : badge.label;
                const flatLocalIcon = FLAT_LOCAL_ICONS[a.kind as AchievementKind];
                if (flatLocalIcon) {
                  return (
                    <GameIcon
                      key={a.kind}
                      src={localBadgeIconSrc(flatLocalIcon)}
                      label={label}
                      size={28}
                      round
                      preview
                    />
                  );
                }
                return <BadgePlaceholder key={a.kind} label={label} size={28} round />;
              })}
            </span>
          )}
        </div>
      </div>

      {maxed ? (
        <span className="hidden w-40 shrink-0 text-right text-xs font-semibold text-amber-300 sm:block">Max level</span>
      ) : (
      <div className="hidden w-40 shrink-0 sm:block">
        <div className="flex items-center justify-between text-xs text-gray-400">
          <span>XP to next level</span>
          <span>{hasLiveXp ? `${percent}%` : "—"}</span>
        </div>
        <div className="mt-1 h-2 rounded bg-neutral-700">
          {hasLiveXp && (
            <div
              className={`h-2 rounded ${percent >= 100 ? "bg-yellow-500" : "bg-blue-500"}`}
              style={{ width: `${percent}%` }}
            />
          )}
        </div>
        <div className="mt-0.5 text-xs text-gray-500">{barText}</div>
      </div>
      )}

      <ChevronRight />
    </Link>
  );
}