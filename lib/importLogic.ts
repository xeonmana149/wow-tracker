import type { SupabaseClient } from "@supabase/supabase-js";
import { iconUrlForFileId, PRIMARY_PROFESSIONS } from "./icons";
import { withoutBlankStats } from "./stats";
import {
  ACHIEVEMENT_MESSAGE,
  awardAchievement,
  awardTier,
  tierMessage,
  isWithinFoundingWindow,
  computeCounter,
  TIERED_ACHIEVEMENT_KINDS,
  PERSONALITY_BADGES,
  LEVEL_MILESTONES,
  RIDING_BADGES,
  RIDING_STAT,
  MAX_CHARACTER_LEVEL,
  TOP_PVP_RANK_CAP,
  type AchievementKind,
  type TieredAchievementKind,
  type AchievementTier,
} from "./achievements";
import { checkAccountAchievements } from "./accountAchievements";
import { applyLiveObservation, ensureItemsExist, isUnloadedItem } from "./items";
// Site-wide Activity Log mirroring (2026-10-03, "basic version... toggles
// that control which events the Activity feed highlights" - the Settings
// page's Notifications tab) - see the big comment down by the
// `activity_events` insert at the bottom of applyImport for why this reuses
// the SAME `events` array that table has always been built from, rather than
// recomputing anything.
import { logActivity } from "./activityLog";
import { cleanTitle } from "./titles";
import { LEGACY_CAP } from "./legacy";
import { MAX_POINTS, pointsForLevel } from "./talents";
import {
  formatPlayed,
  logAuctionEvents,
  logDuelEvents,
  logFirstBossKills,
  logInstanceClears,
  logItemEvents,
  logNewMounts,
  logPvpEvents,
  logReputationMilestones,
  logRiding,
  type AuctionLogEntry,
  type BossGroupEntry,
  type DuelLogEntry,
  type ItemLogEntry,
  type MountLogEntry,
  type PvpLogEntry,
} from "./activityExtras";
import { statTime, recordStatHistory, type StoredStat } from "./statHistory";
import { keepFinds } from "./findStore";
import { cleanAttune } from "./attunements";
import { heldAfter } from "./heldGear";
import { ownedAfter } from "./ownedGear";
import { purseRows } from "./currencies";
import { keepCosts } from "./vendorCosts";
import { normalizeLootStats } from "./lootStats";
import { attachSessions, cleanSessions } from "./runAddon";

export type ParsedTraitNode = {
  entryID?: number;
  name?: string;
  tree?: string;
  rank: number;
  maxRank?: number;
};

export type ParsedExport = {
  meta?: { exportedAt?: string };
  basic?: {
    // What each name source gave (addon 1.9.26 auto name probe)
    nameProbe?: Record<string, unknown>;
    // The game API name, which stops at the first space (the first name)
    fullName?: string;
    // The title around the name in game ("Sergeant {name}"), "" for none (addon 1.9.29+)
    title?: string;
    name?: string;
    race?: string;
    class?: string;
    faction?: string;
    realm?: string;
    level?: number;
    money?: number;
    guild?: string | null;
    honor?: number;
    deaths?: number;
    pvpKills?: number;
    // XP within the character's CURRENT level (not toward the level cap) -
    // xpMax comes back 0 at the level cap, since there's no more bar left
    // to fill; the site treats that as "no live XP bar" rather than 0%.
    xp?: number;
    xpMax?: number;
    // Total time played, in seconds (2026-09-27, "Addicted" achievement).
    // Fetched by the addon via the async RequestTimePlayed()/TIME_PLAYED_MSG
    // pair, not part of the Statistics-pane sweep - see the addon's
    // collectBasic() and lib/achievements.ts's TieredAchievementKind
    // comment for why this is handled separately from every other tiered
    // achievement. Missing/undefined until that event has fired at least
    // once on the player's client.
    timePlayedSeconds?: number;
  };
  stats?: {
    maxHealth?: number;
    maxMana?: number;
    moveSpeedPercent?: number;
    strength?: number;
    agility?: number;
    intellect?: number;
    stamina?: number;
    spirit?: number;
    attackPower?: number;
    critChancePercent?: number;
    dodgeChancePercent?: number;
    parryChancePercent?: number;
    armor?: number;
    defense?: number;
    mainHandMin?: number;
    mainHandMax?: number;
    resistances?: {
      arcane?: number;
      fire?: number;
      frost?: number;
      nature?: number;
      shadow?: number;
    };
  };
  // recipes is only ever present for a profession whose trade skill window
  // has actually been opened at least once since the addon started
  // tracking this - there's no API that can list known recipes without
  // that window being open, on either the old or new profession UI. When
  // it's missing, whatever recipes are already recorded from an earlier
  // sync are left untouched rather than being cleared.
  //
  // A recipe entry is a bare string on an addon build from before 1.3.0 (no
  // icon capture yet), a { name, icon, id } object on 1.3.0, or the fuller
  // shape below (reagents + tooltip text + quality color) from the version
  // after that - all normalized to one consistent object shape before
  // being stored, so the site never has to care which addon version a
  // given sync came from. `color` is a bare "rrggbb" hex string (no '#'),
  // read straight off the item's own rendered tooltip color in-game (same
  // trick already used for gear - see importLogic's gear color handling
  // below), since this server's items don't reliably carry quality any
  // other way.
  professions?: {
    name: string;
    skill: number;
    maxSkill?: number;
    recipes?: (
      | string
      | {
          name: string;
          icon?: number | string | null;
          id?: number;
          reagents?: {
            itemID: number;
            name: string;
            icon?: number | string | null;
            quantity: number;
            color?: string | null;
          }[];
          tooltip?: string[];
          color?: string | null;
        }
    )[];
  }[];
  gear?: Record<
    string,
    { link: string; name: string; id?: number; color?: string; icon?: number; tooltip?: string[] }
  >;
  // Every item seen in bags/bank on this sync. Only wearable gear is kept
  // per character (lib/heldGear.ts, since 2026-12-27); the rest is purely fed
  // through the same item-database pipeline as gear so items get real,
  // verified data before anyone's necessarily equipped them. See the
  // 2026-09-24 chat and addon 1.7.0's collectContainerItems().
  bagItems?: { id?: number; name: string; color?: string; icon?: number; tooltip?: string[] }[];
  // Legacy perks bought in game (addon 1.9.18+, collectLegacyPerks): each
  // tree the addon could read (read: true), with the perks bought in it,
  // and the Legacy Points the trees share.
  legacyPerks?: {
    trees?: {
      id?: number;
      name?: string;
      read?: boolean;
      perks?: { name?: string; rank?: number; maxRank?: number; nodeID?: number; spellID?: number }[];
    }[];
    points?: { spent?: number; unspent?: number };
  };
  traits?: {
    experimental?: boolean;
    error?: string;
    configs?: { configID: number; nodes: ParsedTraitNode[] }[];
  };
  // Every stat the in-game Statistics pane reports (Phase 1 of the
  // 2026-09-25 Statistics feature - see collectStatistics() in the addon).
  // Captured wholesale rather than a curated subset, so a future badge idea
  // never needs another addon update just to start tracking a stat that
  // wasn't grabbed before. value is already formatted by the client
  // ("1,502", or "--" for a stat never recorded) and stored as-is.
  statistics?: { id: number; category: string; name: string; value: string }[];
  // "Legacy Challenges" - the REAL Blizzard-server Achievements pane
  // (GetCategoryList/GetAchievementInfo/GetAchievementCriteriaInfo), a
  // completely separate system from the Statistics pane above. Confirmed
  // small (111 achievements/29 categories) via the addon's
  // `/wft achievementsprobe` diagnostic on 2026-09-27, so synced wholesale
  // rather than a curated subset - see collectLegacyAchievements() in the
  // addon. criteria is the per-achievement checklist (e.g. one entry per
  // required dungeon/zone), undefined for achievements with none.
  legacyAchievements?: {
    id: number;
    category: string;
    name: string;
    completed: boolean;
    // The day the game says it was completed, "YYYY-MM-DD" (addon 1.9.2+) -
    // used to date the completion and its activity entry properly, even
    // for challenges finished before the addon was installed.
    completedDate?: string;
    description?: string;
    criteria?: { text: string; completed: boolean }[];
    // The achievement's own Blizzard icon fileID (addon 1.8.6+) - fed
    // through the same iconUrlForFileId() helper as item/gear icons
    // elsewhere on the site, so these read as real WoW achievement icons
    // rather than a generic placeholder. Undefined on exports from an
    // older addon version.
    icon?: number;
    // Blizzard's own achievement point value (addon 1.8.7+) - CONFIRMED
    // WRONG/UNRELATED as of 2026-09-27 (comes back 0 for achievements that
    // genuinely award real Legacy Points in game). Kept for reference only -
    // the site does NOT use this for scoring. See uiPoints below.
    points?: number;
    // The REAL Legacy Point value (addon 1.8.8+), scraped straight off the
    // rendered Legacy Challenges panel UI since no API exposes it - see the
    // addon's scanLegacyPointsFromUI(). Undefined until that achievement's
    // row has actually been seen on screen at least once (any character, any
    // session - builds up over time as the panel gets browsed), or on
    // exports from an older addon version.
    uiPoints?: number;
  }[];
  // PvP rank (2026-10-03, addon 1.9.0+) - scraped off the real in-game
  // "Player vs. Player" panel's widget tree via the addon's
  // scanPvpRankFromUI(), since neither this server's classic rank API
  // (UnitPVPRank/GetPVPRankInfo - confirmed missing entirely via
  // /wft pvpdump) nor GetPVPLifetimeStats()/GetPVPThisWeekStats() (confirmed
  // to return nil even for a character with real PvP activity) give us
  // anything usable. `rank` is the plain numeric rank badge the panel shows
  // (0 = "Civilian" on this server, confirmed up to a cap of 14 via the
  // panel's own "...up to a maximum of 24750 for Rank 14" text) - this is
  // what top_pvp_rank is awarded from, not rankName, since the rank TITLES
  // are this server's own naming and not worth hand-mapping when the panel
  // already hands us the number directly. Like legacyAchievements.uiPoints,
  // this is opportunistic: undefined until the player has actually opened
  // that panel at least once (this session or a past one - the addon caches
  // its highest-ever-seen reading in WFTSyncDB).
  pvpRank?: {
    rank: number;
    rankName?: string;
    points?: number;
    pointsMax?: number;
  };
  // Reputation pane (addon 1.9.2+) - every faction with its standing
  // (1 Hated ... 8 Exalted) and progress within that standing
  reputations?: {
    id?: number;
    name: string;
    header?: string;
    standing: number;
    standingLabel?: string;
    value?: number;
    max?: number;
  }[];
  // PvP kill/death log, plus deaths to monsters and the environment
  // (addon 1.9.5+) - see lib/activityExtras.ts
  pvpEvents?: PvpLogEntry[];
  // Finished duels you were in (addon 1.9.5+)
  duelEvents?: DuelLogEntry[];
  // Mounts learned (addon 1.9.35+)
  mountEvents?: MountLogEntry[];
  // Group members at each boss kill (addon 1.9.5+)
  bossGroups?: BossGroupEntry[];
  // Exact time and played time of each level-up, keyed by level as a
  // string (addon 1.9.5+)
  levelTimes?: Record<string, { t?: number; played?: number }>;
  // Auction House sales/purchases from mail invoices (addon 1.9.5+)
  auctionEvents?: AuctionLogEntry[];
  // Epic+ items won/looted/crafted/traded (addon 1.9.5+)
  itemEvents?: ItemLogEntry[];
  // Lifetime gathering, chests and loot by quality (addon 1.9.20+, lib/lootStats.ts)
  lootStats?: unknown;
  // Loot, rolls, gold, XP and quests per dungeon/raid visit (addon 1.9.25, lib/runAddon.ts)
  runLog?: unknown;
  // What vendors ask in currencies (addon 1.9.34+, lib/vendorCosts.ts)
  vendorCosts?: unknown;
  // When each statistic last changed in-game, unix seconds keyed by stat
  // ID as a string (addon 1.9.5+) - see lib/statHistory.ts
  statTimes?: Record<string, number>;
  // Honor and lifetime kill counts (addon 1.9.2+). Any of these can be
  // missing when this client doesn't answer the API.
  pvp?: {
    honor?: number;
    honorMax?: number;
    honorLevel?: number;
    lifetimeHonorableKills?: number;
    lifetimeDishonorableKills?: number;
    highestRank?: number;
    todayHonorableKills?: number;
    todayDishonorableKills?: number;
    // Honor counted from the game's honor messages since addon 1.9.10 was
    // installed (UnitHonor read 0 after a kill on this client)
    honorTracked?: number;
  };
};

// Addon gear key -> the site's Equipped Gear slot name. "shirt" and
// "tabard" aren't tracked, so they're left out on purpose.
const GEAR_SLOT_MAP: Record<string, string> = {
  head: "Head",
  neck: "Neck",
  shoulder: "Shoulders",
  back: "Back",
  chest: "Chest",
  wrist: "Wrists",
  hands: "Hands",
  waist: "Waist",
  legs: "Legs",
  feet: "Feet",
  finger1: "Ring 1",
  finger2: "Ring 2",
  trinket1: "Trinket 1",
  trinket2: "Trinket 2",
  mainHand: "Main Hand",
  offHand: "Off Hand",
  ranged: "Ranged / Relic",
};

// Maps a site stat key to how to pull the matching number out of the addon
// export. Only stats the addon actually reads are listed here - anything
// not covered here (weapon damage range, hit%, Defense) is left alone so an
// import never overwrites what you've typed in by hand for those.
const STAT_MAP: Record<string, (d: ParsedExport) => number | null | undefined> = {
  max_health: (d) => d.stats?.maxHealth,
  max_mana: (d) => d.stats?.maxMana,
  movement_speed: (d) =>
    d.stats?.moveSpeedPercent && d.stats.moveSpeedPercent > 0 ? d.stats.moveSpeedPercent : null,
  strength: (d) => d.stats?.strength,
  agility: (d) => d.stats?.agility,
  intellect: (d) => d.stats?.intellect,
  stamina: (d) => d.stats?.stamina,
  spirit: (d) => d.stats?.spirit,
  attack_power: (d) => d.stats?.attackPower,
  crit_strike: (d) => d.stats?.critChancePercent,
  dodge: (d) => d.stats?.dodgeChancePercent,
  parry: (d) => d.stats?.parryChancePercent,
  armor: (d) => d.stats?.armor,
  defense: (d) => d.stats?.defense,
  main_hand_min: (d) => d.stats?.mainHandMin,
  main_hand_max: (d) => d.stats?.mainHandMax,
  res_arcane: (d) => d.stats?.resistances?.arcane,
  res_fire: (d) => d.stats?.resistances?.fire,
  res_frost: (d) => d.stats?.resistances?.frost,
  res_nature: (d) => d.stats?.resistances?.nature,
  res_shadow: (d) => d.stats?.resistances?.shadow,
};

const MAX_SKILL = 300;

export type ImportResult = {
  gearChanges: string[];
  talentApplied: string[];
  talentUnknown: string[];
};

type ActivityEvent = {
  character_id: string | null;
  user_id: string;
  kind:
    | "level_up"
    | "profession_maxed"
    | "character_created"
    | "epic_gear"
    | "gold_milestone"
    | "pvp_rank_up"
    | "achievement_earned"
    // 2026-10-03 ("we should add it to the other activity feeds") - see
    // sql/activity-events-legacy-completed.sql for widening
    // activity_events.kind's CHECK constraint to allow this value too.
    | "legacy_completed";
  message: string;
  // Which specific achievement this row is about, and its tier if tiered -
  // only set on "achievement_earned" rows (2026-09-25), so the Activity
  // sidebar and Recent Activity can render the real badge art instead of a
  // generic icon. Left undefined (-> null in the DB) for every other kind,
  // and for the account-wide achievements below, which checkAccountAchievements
  // reports as plain strings with no achievement kind to attach.
  achievement_kind?: TieredAchievementKind | AchievementKind;
  achievement_tier?: AchievementTier | null;
  // When it actually happened, if that's known and isn't "now" - e.g. a
  // Legacy Challenge completed before the addon was installed. Left
  // undefined (-> the database's now()) for everything noticed live.
  created_at?: string;
};

// "YYYY-MM-DD" from the addon -> a timestamp (midday UTC, so the day doesn't
// shift in any timezone). Null for anything missing, malformed or in the future.
function gameDateToTimestamp(date: string | undefined): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ts = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(ts.getTime()) || ts.getTime() > Date.now() + 36 * 60 * 60 * 1000) return null;
  return ts.toISOString();
}

// Epic and Legendary item-link quality colors (RRGGBB, as extractItemColor
// in the addon returns them).
const EPIC_COLOR = "a335ee";
const LEGENDARY_COLOR = "ff8000";
// Both together - treated as one "notable gear" narration event in the
// activity feed, even though the achievements they feed into differ (Epic
// counts toward a tiered badge, Legendary is its own one-off badge).
const NOTABLE_GEAR_COLORS = new Set([EPIC_COLOR, LEGENDARY_COLOR]);

// Gold amounts (in real gold, not copper) worth calling out per character.
// 2026-11-09: "gold milestones like 50, 100, 1000, 5000, etc." Each posts once
// per character ever (sql/activity-log-dedupe.sql), even if gold dips and
// climbs back over it
const GOLD_MILESTONES = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];

// MAX_CHARACTER_LEVEL and TOP_PVP_RANK_CAP now live in ./achievements
// (2026-10-03) - centralized so this file, accountAchievements.ts and
// achievementBoard.ts's display logic can't drift from each other the way
// the DB check constraints kept drifting from the code earlier this
// session.

// The professions this server treats as secondary (see the earlier
// correction: no Archaeology on this server, just these three) - used for
// the "Renaissance" achievement (every profession maxed on one character).
const SECONDARY_PROFESSIONS = ["First Aid", "Cooking", "Fishing"];

// Applies a parsed addon export to a character's rows. Shared between the
// browser Import panel (the normal anon-key client, checked by RLS as the
// logged-in owner) and the auto-sync API route (the service-role client,
// since a companion app running on your PC has no browser login session -
// its sync_token is what proves it's allowed to write instead). The import
// steps themselves are identical either way.
export async function applyImport(
  supabase: SupabaseClient,
  characterId: string,
  activeSpec: number,
  professions: { id: string; profession: string; skill: number }[],
  parsed: ParsedExport
): Promise<ImportResult> {
  // Read the character's own current values BEFORE anything below changes
  // them - this is what lets the activity feed notice a level-up or a
  // maxed profession, by comparing against what's about to be written.
  const { data: before, error: beforeError } = await supabase
    .from("characters")
    .select("id, name, level, user_id, money_copper, created_at")
    .eq("id", characterId)
    .single();

  if (beforeError || !before) {
    throw new Error("Character not found");
  }

  const events: ActivityEvent[] = [];

  // First sync (2026-11-05, "backport activity and milestones at the right
  // time"): a character that has never synced before has no stats on file.
  // Everything it already has - levels, maxed professions, epics, gold,
  // statistics-based tiers - happened at some unknown time before tracking
  // started; the game doesn't record when. So instead of awarding all of it
  // "now" and flooding the activity feed with a burst of fake same-minute
  // events, its badges are marked backfilled ("before tracking") and the
  // feed gets one summary line (see the end of this function). Legacy
  // Challenges are the exception - the game DOES date those.
  const { count: priorStatCount } = await supabase
    .from("character_stats")
    .select("stat", { count: "exact", head: true })
    .eq("character_id", characterId);
  const isFirstSync = (priorStatCount ?? 0) === 0;

  // Founding Member - checked on every sync rather than just at creation,
  // so it still gets awarded retroactively to characters created before
  // this achievement existed. awardAchievement's own conflict handling
  // means this is harmless to call repeatedly.
  if (before.created_at && isWithinFoundingWindow(before.created_at)) {
    const earned = await awardAchievement(supabase, characterId, "founding_member");
    if (earned) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "founding_member",
        achievement_tier: null,
        message: ACHIEVEMENT_MESSAGE.founding_member(before.name),
      });
    }
  }

  // Character Created (2026-09-25) - replaces the old always-shown, always-
  // WoW-CDN-icon "Created <date>" badge that lived only in CharacterCard.tsx
  // with a real one-off achievement, so it goes through the same local-art/
  // BadgePlaceholder rendering as everything else and shows up on the
  // achievements page. Every character earns this, so it's unconditional -
  // same retroactive-on-every-sync pattern as Founding Member above, but
  // backdated to the character's REAL created_at (not whenever it happened
  // to get backfilled) so "when earned" stays meaningful. Only logged to
  // the activity feed for a character that was JUST created (within the
  // last few minutes) - otherwise backfilling every existing character the
  // first time they sync after this shipped would flood Recent Activity
  // with "was created!" events for characters that are actually old.
  if (before.created_at) {
    const createdEarned = await awardAchievement(
      supabase,
      characterId,
      "character_created",
      before.created_at
    );
    if (createdEarned) {
      const justCreated = Date.now() - new Date(before.created_at).getTime() < 5 * 60 * 1000;
      if (justCreated) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "achievement_earned",
          achievement_kind: "character_created",
          achievement_tier: null,
          message: ACHIEVEMENT_MESSAGE.character_created(before.name),
        });
      }
    }
  }

  // 1. Character-level fields.
  const charUpdate: Record<string, number | string | object> = {};
  if (typeof parsed.basic?.level === "number") charUpdate.level = parsed.basic.level;
  if (typeof parsed.basic?.money === "number") charUpdate.money_copper = parsed.basic.money;
  if (parsed.basic?.guild) charUpdate.guild = parsed.basic.guild;
  // Confirmed via /wft probe that this server's client exposes the older
  // honor-as-a-resource-bar API (UnitHonor), so this is a real live value
  // from the addon now, not a manual field anymore.
  if (typeof parsed.basic?.honor === "number") charUpdate.honor_points = parsed.basic.honor;
  // ...except it can read 0 while you're earning honor, so the addon's own
  // tally (1.9.10+) is used when it's higher
  const honorTracked = parsed.pvp?.honorTracked;
  if (typeof honorTracked === "number" && honorTracked > ((charUpdate.honor_points as number | undefined) ?? 0)) {
    charUpdate.honor_points = honorTracked;
  }
  // Race and class don't realistically change once a character exists, but
  // keeping them synced from the addon (rather than only ever set once at
  // creation) means a wrong value never has to be hand-fixed - it just
  // corrects itself on the next sync.
  if (parsed.basic?.race) charUpdate.race = parsed.basic.race;
  if (parsed.basic?.class) charUpdate.class = parsed.basic.class;
  // Deaths and PvP kills are counters the addon keeps itself (nothing on
  // this server tracks them for us) - they only ever count up, so like
  // level/gold/honor it's always safe to overwrite with whatever the addon
  // last reported, never something to hand-edit.
  if (typeof parsed.basic?.deaths === "number") charUpdate.deaths = parsed.basic.deaths;
  // PvP kills (2026-12-01, "use the game's lifetime honorable kills for the
  // count"): the game's own lifetime HKs (pvp.lifetimeHonorableKills), or
  // the addon's count of kills it logged if that's higher (or the game's
  // reads nothing).
  {
    const logged = typeof parsed.basic?.pvpKills === "number" ? parsed.basic.pvpKills : null;
    const lifetime = parsed.pvp && typeof (parsed.pvp as { lifetimeHonorableKills?: unknown }).lifetimeHonorableKills === "number"
      ? (parsed.pvp as { lifetimeHonorableKills: number }).lifetimeHonorableKills
      : null;
    if (logged !== null || lifetime !== null) charUpdate.pvp_kills = Math.max(logged ?? 0, lifetime ?? 0);
  }
  // Live XP within the current level - see the ParsedExport type above for
  // why xpMax can legitimately be 0 (level cap, no bar left to fill).
  if (typeof parsed.basic?.xp === "number") charUpdate.xp = parsed.basic.xp;
  if (typeof parsed.basic?.xpMax === "number") charUpdate.xp_max = parsed.basic.xpMax;
  // Persisted for display (2026-09-27 fix) - the Addicted achievement card
  // was correctly awarding its Copper/Silver/etc. tier but always showing a
  // stuck "0" on its progress bar, because this value used to only exist
  // transiently down in the Addicted-tier block below, never actually saved
  // anywhere achievementBoard.ts could read back. Same idea as recipesCount
  // getting summed fresh for the "recipes" achievement's live value.
  if (typeof parsed.basic?.timePlayedSeconds === "number" && parsed.basic.timePlayedSeconds > 0) {
    charUpdate.time_played_hours = Math.floor(parsed.basic.timePlayedSeconds / 3600);
  }
  // PvP rank (2026-10-03) - see the ParsedExport.pvpRank comment above.
  // Persisted for display the same way deaths/pvp_kills are - the addon
  // already only ever reports its highest-ever-seen rank, so a plain
  // overwrite is safe here too.
  if (typeof parsed.pvpRank?.rank === "number") charUpdate.top_pvp_rank = parsed.pvpRank.rank;
  // The rank's title rides along in the pvp blob (2026-12-01, lib/pvpRank.ts)
  // and so does the title the character wears (2026-12-04)
  if (parsed.pvp && typeof parsed.pvp === "object") {
    const rankName = typeof parsed.pvpRank?.rankName === "string" ? parsed.pvpRank.rankName : undefined;
    const title = typeof parsed.basic?.title === "string" ? cleanTitle(parsed.basic.title) : undefined;
    // Raid attunements ride along too (addon 1.9.34+, lib/attunements.ts)
    const attune = cleanAttune((parsed.pvp as { attune?: unknown }).attune) ?? undefined;
    // and so do the currencies it holds (lib/currencies.ts)
    const list = purseRows((parsed.pvp as { purse?: unknown }).purse);
    // and the gear it has, worn or not. If that can't be read this time, the
    // whole column waits for the next sync rather than losing the list
    const had = await ownedAfter(supabase, characterId, Object.values(parsed.gear ?? {}), parsed.bagItems).catch((e) => {
      console.warn("owned gear not read:", e);
      return null;
    });
    // with what's in the bags right now, for gear sets (lib/heldGear.ts)
    if (had) charUpdate.pvp = { ...parsed.pvp, attune, owned: had.owned, held: heldAfter(had.held, parsed.gear ?? {}, parsed.bagItems, Math.floor(Date.now() / 1000)), purse: list ? { list } : undefined, ...(rankName ? { rankName } : {}), ...(title !== undefined ? { title } : {}) };
  }

  if (Object.keys(charUpdate).length > 0) {
    const { error } = await supabase.from("characters").update(charUpdate).eq("id", characterId);
    if (error) throw new Error(error.message);
  }

  try {
    await keepCosts(parsed.vendorCosts);
  } catch (e) {
    console.warn("vendor prices not kept:", e);
  }

  // Loot and gathering counters (addon 1.9.20+). A separate write, so a
  // database without the loot_stats column yet (sql/loot-stats.sql) can't
  // fail the whole sync.
  // Per-run sessions (addon 1.9.25, lib/runAddon.ts) ride along in the same
  // column, and are laid over the runs they belong to
  const lootStats = normalizeLootStats(parsed.lootStats);
  const runLog = cleanSessions(parsed.runLog);
  if (lootStats) {
    // The addon forgets all but the last 25 finds, so the site keeps them
    try {
      const { data: had } = await supabase.from("characters").select("recent:loot_stats->recent").eq("id", characterId).maybeSingle();
      await keepFinds(characterId, normalizeLootStats({ recent: had?.recent })?.recent ?? [], lootStats.recent);
    } catch (e) {
      console.warn("finds not kept:", e);
    }
    const { error } = await supabase
      .from("characters")
      .update({ loot_stats: runLog.length ? { ...lootStats, runLog } : lootStats })
      .eq("id", characterId);
    if (error) console.warn("loot_stats not saved:", error.message);
  }
  if (runLog.length) {
    try {
      await attachSessions(supabase, characterId, before.name, runLog);
    } catch (e) {
      console.warn("run sessions not attached:", e);
    }
  }

  // Top PvP Rank achievement (2026-10-03) - a one-off badge, same shape as
  // max_level/legendary_item, awarded once the addon's scanned rank (see
  // scanPvpRankFromUI in the addon) reaches the cap the panel itself
  // reports (14 - confirmed via its own "...up to a maximum of 24750 for
  // Rank 14" text). awardAchievement's own (character_id, kind) conflict
  // handling means this is safe to call on every sync once the cap is hit,
  // not just the sync that first crosses it.
  if (typeof parsed.pvpRank?.rank === "number" && parsed.pvpRank.rank >= TOP_PVP_RANK_CAP) {
    const earned = await awardAchievement(supabase, characterId, "top_pvp_rank");
    if (earned) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "top_pvp_rank",
        achievement_tier: null,
        message: ACHIEVEMENT_MESSAGE.top_pvp_rank(before.name),
      });
    }
  }

  // On a first sync the sync route has usually just created the character
  // AT the exported level, so before.level === the new level and nothing
  // would ever count as "crossed" - every milestone already reached is
  // awarded instead (as backfilled, see isFirstSync above).
  if (
    typeof parsed.basic?.level === "number" &&
    (parsed.basic.level > before.level || isFirstSync)
  ) {
    // Played time on the level-up (2026-11-09) - the addon's exact note
    // for that level when it has one (1.9.5+, also gives the real time),
    // else total played as of this export.
    //
    // 2026-11-19: one row per level gained, not just the newest - an alt
    // played for an evening between syncs (3 to 7) used to post only
    // "reached level 7". Levels in between are posted when the addon noted
    // them, so each carries its own real time and played time.
    const newLevel = parsed.basic.level;
    const levelsGained: number[] = [];
    if (!isFirstSync) {
      for (let lvl = Math.max(before.level + 1, newLevel - 59); lvl < newLevel; lvl++) {
        if (parsed.levelTimes?.[String(lvl)]) levelsGained.push(lvl);
      }
    }
    levelsGained.push(newLevel);
    for (const lvl of levelsGained) {
      const levelNote = parsed.levelTimes?.[String(lvl)];
      const played =
        typeof levelNote?.played === "number"
          ? levelNote.played
          : lvl === newLevel
            ? parsed.basic.timePlayedSeconds
            : undefined;
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "level_up",
        message: `${before.name} reached level ${lvl}${
          typeof played === "number" && played > 0 && !isFirstSync ? ` (${formatPlayed(played)} played)` : ""
        }`,
        ...(typeof levelNote?.t === "number" && levelNote.t > 0 && !isFirstSync
          ? { created_at: new Date(levelNote.t * 1000).toISOString() }
          : {}),
      });
    }

    // Level badges carry the time the level was really reached (2026-12-18,
    // "I got the level cap achievement ages after I actually hit level
    // 60"): the addon's note for that level when it has one, else now.
    const levelReachedAt = (lvl: number): string | undefined => {
      const t = parsed.levelTimes?.[String(lvl)]?.t;
      if (isFirstSync || typeof t !== "number" || t <= 0) return undefined;
      const ms = t * 1000;
      return ms <= Date.now() + 60 * 60 * 1000 ? new Date(ms).toISOString() : undefined;
    };

    if (parsed.basic.level >= MAX_CHARACTER_LEVEL) {
      const capAt = levelReachedAt(MAX_CHARACTER_LEVEL);
      const earned = await awardAchievement(supabase, characterId, "max_level", capAt);
      if (earned) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "achievement_earned",
          achievement_kind: "max_level",
          achievement_tier: null,
          message: ACHIEVEMENT_MESSAGE.max_level(before.name),
          ...(capAt ? { created_at: capAt } : {}),
        });
      }
    }

    // Level milestones - one-off callouts every 10 levels short of the cap
    // (2026-09-25), same "crossed a threshold this sync" shape as the gold
    // milestones below, but these ARE real achievements (via awardAchievement,
    // not just activity-feed narration), since the point is leveling up
    // feeling like it earns something the whole way to 60, not just at the
    // cap. awardAchievement's own (character_id, kind) conflict handling
    // means a sync that jumps straight past several milestones at once
    // (e.g. a rested-XP dungeon run taking someone from 8 to 24) still
    // correctly awards every one crossed, not just the highest.
    for (const milestone of LEVEL_MILESTONES) {
      if ((before.level < milestone.level || isFirstSync) && parsed.basic.level >= milestone.level) {
        const milestoneAt = levelReachedAt(milestone.level);
        const milestoneEarned = await awardAchievement(supabase, characterId, milestone.kind, milestoneAt);
        if (milestoneEarned) {
          events.push({
            character_id: characterId,
            user_id: before.user_id,
            kind: "achievement_earned",
            achievement_kind: milestone.kind,
            achievement_tier: null,
            message: ACHIEVEMENT_MESSAGE[milestone.kind](before.name),
            ...(milestoneAt ? { created_at: milestoneAt } : {}),
          });
        }
      }
    }
  }

  // Level badges a character is already past but never got (2026-12-09,
  // "my friend diyos says he hasn't hit level 10 even though hes sixty"):
  // the milestones above only run on a sync that raised the level or was
  // the first, so a character already on the site at 60 before they
  // existed (or before its first addon sync) never got them. Each sync
  // fills in any missing, marked "before tracking" with no activity post.
  const syncedLevel = parsed.basic?.level;
  if (typeof syncedLevel === "number" && !isFirstSync) {
    const missing = LEVEL_MILESTONES.filter((m) => syncedLevel >= m.level && syncedLevel <= before.level);
    if (missing.length) {
      try {
        await supabase.from("achievements").upsert(
          missing.map((m) => ({ character_id: characterId, kind: m.kind, earned_at: new Date().toISOString(), backfilled: true })),
          { onConflict: "character_id,kind", ignoreDuplicates: true }
        );
      } catch {
        // ignored on purpose - never blocks the sync itself
      }
    }
  }

  // Gold milestones - fire once when a sync's new balance crosses a
  // threshold that the previous known balance hadn't reached yet. Uses
  // the "before" row read at the top of this function, so a single sync
  // can only ever cross each threshold once (no double-firing on a
  // future sync that stays above it). This is just activity-feed
  // narration off the live balance - the tiered "gold" ACHIEVEMENT is
  // separate and now sourced from the Statistics pane's lifetime "Total
  // gold acquired" instead (see the Statistics-based badges section
  // further down), so spending gold never takes that badge away.
  if (typeof parsed.basic?.money === "number") {
    const beforeCopper = before.money_copper ?? 0;
    const afterCopper = parsed.basic.money;
    for (const gold of GOLD_MILESTONES) {
      const thresholdCopper = gold * 10000;
      if (beforeCopper < thresholdCopper && afterCopper >= thresholdCopper) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "gold_milestone",
          message: `${before.name} hit ${gold} gold`,
        });
      }
    }
  }

  // 2. Stats.
  const statRows = withoutBlankStats(
    Object.entries(STAT_MAP)
      .map(([stat, get]) => ({ stat, value: get(parsed) }))
      .filter((r): r is { stat: string; value: number } => typeof r.value === "number")
  ).map((r) => ({ character_id: characterId, stat: r.stat, value: r.value }));

  if (statRows.length > 0) {
    const { error } = await supabase
      .from("character_stats")
      .upsert(statRows, { onConflict: "character_id,stat" });
    if (error) throw new Error(error.message);
  }

  // 3. Professions - update ones you already track, add ones you don't yet.
  //    Also notes when a profession crosses the max-skill line for the
  //    first time, for the activity feed. `updatedProfessions` mirrors
  //    what's now in the database, so the Renaissance check below (which
  //    needs to see the character's FULL profession list, not just what
  //    this one sync touched) has an accurate picture to work from.
  const updatedProfessions = professions.map((p) => ({ ...p }));
  for (const p of parsed.professions ?? []) {
    const skill = Math.min(MAX_SKILL, Math.max(1, p.skill || 1));
    // Recipe entries from an older addon build (bare string, or missing
    // reagents/tooltip) are normalized to the one full shape everything
    // else uses, so the site never needs to branch on which addon version
    // a sync came from.
    const recipes = p.recipes?.map((r) =>
      typeof r === "string"
        ? { name: r }
        : {
            name: r.name,
            icon: r.icon ?? null,
            id: r.id,
            reagents: r.reagents,
            tooltip: r.tooltip,
            color: r.color ?? null,
          }
    );
    const existing = professions.find(
      (x) => x.profession.toLowerCase() === p.name.toLowerCase()
    );
    if (existing) {
      const profUpdate: Record<string, number | typeof recipes> = {};
      if (existing.skill !== skill) profUpdate.skill = skill;
      // Only touch recipes when the addon actually sent some for this sync
      // (meaning the trade skill window was opened) - otherwise leave
      // whatever's already recorded from an earlier visit alone.
      if (recipes && recipes.length > 0) profUpdate.recipes = recipes;
      if (Object.keys(profUpdate).length > 0) {
        await supabase.from("character_professions").update(profUpdate).eq("id", existing.id);
      }
      const tracked = updatedProfessions.find((x) => x.id === existing.id);
      if (tracked) tracked.skill = skill;

      if (skill >= MAX_SKILL && existing.skill < MAX_SKILL) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "profession_maxed",
          message: `${before.name} maxed ${p.name}`,
        });
        const earned = await awardAchievement(supabase, characterId, "maxed_profession");
        if (earned) {
          events.push({
            character_id: characterId,
            user_id: before.user_id,
            kind: "achievement_earned",
            achievement_kind: "maxed_profession",
            achievement_tier: null,
            message: ACHIEVEMENT_MESSAGE.maxed_profession(before.name),
          });
        }
      }
    } else {
      await supabase.from("character_professions").insert({
        character_id: characterId,
        profession: p.name,
        skill,
        ...(recipes && recipes.length > 0 ? { recipes } : {}),
      });
      updatedProfessions.push({ id: "", profession: p.name, skill });

      if (skill >= MAX_SKILL) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "profession_maxed",
          message: `${before.name} maxed ${p.name}`,
        });
        const earned = await awardAchievement(supabase, characterId, "maxed_profession");
        if (earned) {
          events.push({
            character_id: characterId,
            user_id: before.user_id,
            kind: "achievement_earned",
            achievement_kind: "maxed_profession",
            achievement_tier: null,
            message: ACHIEVEMENT_MESSAGE.maxed_profession(before.name),
          });
        }
      }
    }
  }

  // Renaissance - every profession this character can have (2 primary +
  // all 3 secondary) maxed out at once.
  const maxedPrimaryCount = updatedProfessions.filter(
    (p) => PRIMARY_PROFESSIONS.includes(p.profession) && p.skill >= MAX_SKILL
  ).length;
  const maxedSecondaryCount = updatedProfessions.filter(
    (p) => SECONDARY_PROFESSIONS.includes(p.profession) && p.skill >= MAX_SKILL
  ).length;
  if (maxedPrimaryCount >= 2 && maxedSecondaryCount >= SECONDARY_PROFESSIONS.length) {
    const earned = await awardAchievement(supabase, characterId, "renaissance");
    if (earned) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "renaissance",
        achievement_tier: null,
        message: ACHIEVEMENT_MESSAGE.renaissance(before.name),
      });
    }
  }

  // Recipes known - summed across every profession the character has, not
  // just the one(s) touched this sync, since the badge reflects the whole
  // shared library. Queried fresh from the DB (rather than from
  // `updatedProfessions`, which only tracks skill in memory) so it reflects
  // whatever was just written above. Also splits out a Cooking-only count
  // for the "Master Chef" badge (2026-09-26) - same profession-derived
  // special case as the all-professions "recipes"/Artisan badge above, just
  // scoped to one profession, so both are computed from this single query.
  const { data: allProfessionRecipes } = await supabase
    .from("character_professions")
    .select("profession, recipes")
    .eq("character_id", characterId);
  const totalRecipes = (allProfessionRecipes ?? []).reduce(
    (n, p) => n + (Array.isArray(p.recipes) ? p.recipes.length : 0),
    0
  );
  if (totalRecipes > 0) {
    const tier = await awardTier(supabase, characterId, "recipes", totalRecipes);
    if (tier) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "recipes",
        achievement_tier: tier,
        message: tierMessage("recipes", before.name, tier),
      });
    }
  }
  const cookingRecipes = (allProfessionRecipes ?? []).reduce(
    (n, p) =>
      n +
      (p.profession?.toLowerCase() === "cooking" && Array.isArray(p.recipes)
        ? p.recipes.length
        : 0),
    0
  );
  if (cookingRecipes > 0) {
    const masterChefTier = await awardTier(supabase, characterId, "master_chef", cookingRecipes);
    if (masterChefTier) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "master_chef",
        achievement_tier: masterChefTier,
        message: tierMessage("master_chef", before.name, masterChefTier),
      });
    }
  }

  // Addicted (2026-09-27) - total time played, converted from the addon's
  // raw seconds to whole hours (TIER_DEFS.addicted's thresholds are in
  // hours - much more readable than a seconds count). Same "computed
  // outside character_statistics" special case as recipes/master_chef
  // above, just sourced from parsed.basic instead of character_professions.
  // Skipped entirely (not even a 0-hour award attempt) until the addon's
  // async time-played fetch has actually returned something.
  if (typeof parsed.basic?.timePlayedSeconds === "number" && parsed.basic.timePlayedSeconds > 0) {
    const hoursPlayed = Math.floor(parsed.basic.timePlayedSeconds / 3600);
    const addictedTier = await awardTier(supabase, characterId, "addicted", hoursPlayed);
    if (addictedTier) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "addicted",
        achievement_tier: addictedTier,
        message: tierMessage("addicted", before.name, addictedTier),
      });
    }
  }

  // 4. Equipped gear - upsert whatever's filled, and clear out any tracked
  //    slot that's no longer present in the export (i.e. you unequipped it).
  //    Also compares against what was in each slot before, so equipping a
  //    new Epic or Legendary item (whichever quality - the two are
  //    combined into a single "notable gear" event, not split) can be
  //    logged to the activity feed.
  const { data: previousGear } = await supabase
    .from("equipped_gear")
    .select("slot, item_link, item_quality, item_id, item_name")
    .eq("character_id", characterId);
  const previousBySlot = new Map(
    (
      (previousGear ?? []) as {
        slot: string;
        item_link: string;
        item_quality: string | null;
        item_id: number | null;
        item_name: string | null;
      }[]
    ).map((g) => [g.slot, g])
  );

  // Items the game hadn't loaded yet when the addon read them (blank name,
  // "Retrieving item information" tooltip): their names come from the item
  // database instead, so the slot doesn't show up empty
  const unloadedIds = Object.keys(GEAR_SLOT_MAP)
    .map((s) => parsed.gear?.[s])
    .filter((item) => item && item.id != null && isUnloadedItem(item))
    .map((item) => item!.id as number);
  const knownItems = new Map<number, { name: string | null; quality_color: string | null; tooltip: string[] | null }>();
  if (unloadedIds.length > 0) {
    const { data } = await supabase.from("items").select("id, name, quality_color, tooltip").in("id", unloadedIds);
    for (const row of (data ?? []) as { id: number; name: string | null; quality_color: string | null; tooltip: string[] | null }[]) {
      knownItems.set(row.id, row);
    }
  }

  const gearRows: {
    character_id: string;
    slot: string;
    item_name: string;
    item_link: string;
    item_id: number | null;
    item_quality: string | null;
    item_icon: string | null;
    tooltip: string[];
    updated_at: string;
  }[] = [];
  const emptySlots: string[] = [];
  let equippedNewLegendary = false;
  const newNotable: { message: string; legendary: boolean }[] = [];
  // Whether the addon reported ANY gear at all this export. GetInventoryItemLink
  // can come back nil for every slot if the export was captured before the
  // client had finished loading inventory data from the server (most likely
  // right at login, especially on a laggy connection) - collectGear() then
  // sends back an empty {}, indistinguishable from "you unequipped
  // everything" unless we check for it here. Actually unequipping every
  // single slot at once essentially never happens, while a bad/early read
  // is a real and observed failure mode, so an entirely empty report is
  // treated as "gear wasn't captured this sync" and leaves whatever was
  // already on file alone, rather than wiping it.
  const gearReported = !!parsed.gear && Object.keys(parsed.gear).length > 0;
  for (const [addonSlot, siteSlot] of Object.entries(GEAR_SLOT_MAP)) {
    let item = parsed.gear?.[addonSlot];
    if (!item) {
      if (gearReported) emptySlots.push(siteSlot);
      continue;
    }
    if (isUnloadedItem(item)) {
      const prev = previousBySlot.get(siteSlot);
      // Same item already on file with its real name - keep that row
      if (prev && prev.item_name && item.id != null && prev.item_id === item.id) continue;
      const known = item.id != null ? knownItems.get(item.id) : undefined;
      const knownName = known?.name && !isUnloadedItem({ name: known.name, tooltip: known.tooltip }) ? known.name : null;
      item = {
        ...item,
        name: knownName ?? "",
        // Not the link's quality tag - a half-loaded link always says common
        color: (knownName ? known?.quality_color : null) ?? undefined,
        tooltip: knownName && known?.tooltip ? known.tooltip : [],
      };
    }
    gearRows.push({
      character_id: characterId,
      slot: siteSlot,
      item_name: item.name,
      item_link: item.link,
      item_id: item.id ?? null,
      item_quality: item.color ?? null,
      item_icon: iconUrlForFileId(item.icon),
      tooltip: item.tooltip ?? [],
      updated_at: new Date().toISOString(),
    });

    const quality = item.color?.toLowerCase();
    const prev = previousBySlot.get(siteSlot);
    // By item id where both are known - a half-loaded read has a different
    // link ("[]") for the same item
    const isNewItem =
      prev?.item_id != null && item.id != null ? prev.item_id !== item.id : prev?.item_link !== item.link;
    if (quality && NOTABLE_GEAR_COLORS.has(quality) && isNewItem && item.name) {
      newNotable.push({ message: `${before.name} equipped ${item.name}`, legendary: quality === LEGENDARY_COLOR });
    }
  }
  // Only the first time a character equips each Epic or Legendary
  // (2026-12-14, "dont list everytime he equips the same epic only new
  // ones"): swapping between two sets used to post the same pieces every
  // time they went back on. Anything this character already has an
  // "equipped" post for is left out.
  if (newNotable.length > 0) {
    const { data: posted } = await supabase
      .from("activity_events")
      .select("message")
      .eq("character_id", characterId)
      .eq("kind", "epic_gear")
      .in("message", newNotable.map((n) => n.message));
    const seen = new Set(((posted ?? []) as { message: string }[]).map((p) => p.message));
    for (const n of newNotable) {
      if (seen.has(n.message)) continue;
      seen.add(n.message);
      events.push({ character_id: characterId, user_id: before.user_id, kind: "epic_gear", message: n.message });
      if (n.legendary) equippedNewLegendary = true;
    }
  }

  // The Epic-gear TIER badge is no longer tracked here as a running count -
  // it's sourced from the Statistics pane's own "Epic items acquired" stat
  // in the Statistics-based badges section further down, which is
  // authoritative and already accounts for Epics equipped before this
  // feature existed (a manual counter starting from zero never could).

  // Legendary is its own one-off badge, separate from the Epic tier.
  if (equippedNewLegendary) {
    const earned = await awardAchievement(supabase, characterId, "legendary_item");
    if (earned) {
      events.push({
        character_id: characterId,
        user_id: before.user_id,
        kind: "achievement_earned",
        achievement_kind: "legendary_item",
        achievement_tier: null,
        message: ACHIEVEMENT_MESSAGE.legendary_item(before.name),
      });
    }
  }

  if (gearRows.length > 0) {
    // Keep the items table in sync with what's actually equipped. A live
    // scanned tooltip (present on every gear export from addon 1.6.0+) is
    // the only trustworthy source for an item's real quality/stats - WoW
    // Forever reuses classic item IDs but can rebalance them, and Blizzard's
    // classic API has no idea when that's happened (confirmed 2026-09-24 on
    // Runed Copper Belt: Blizzard says Common/86 Armor/no stats, the live
    // game says Uncommon/91 Armor/+3 Str/+2 Sta). So applyLiveObservation
    // always wins when there's a tooltip to read; ensureItemsExist (an
    // unverified Blizzard-baseline placeholder) only covers the rare case
    // where an item ID came through with no tooltip at all.
    const idsNeedingBaseline: number[] = [];
    const fallbacks = new Map<number, { name?: string; icon?: number | null }>();
    for (const addonSlot of Object.keys(GEAR_SLOT_MAP)) {
      const item = parsed.gear?.[addonSlot];
      if (item?.id == null) continue;
      if (item.tooltip && item.tooltip.length > 0) {
        try {
          await applyLiveObservation(supabase, item.id, {
            name: item.name,
            color: item.color ?? null,
            icon: item.icon ?? null,
            tooltip: item.tooltip,
          });
        } catch (e) {
          // Never let an item-database hiccup block the actual gear sync -
          // the equipped_gear upsert below is what matters for the
          // character page; items can catch up next sync.
          console.error(`applyLiveObservation failed for item ${item.id}:`, e);
        }
      } else {
        idsNeedingBaseline.push(item.id);
        fallbacks.set(item.id, { name: item.name, icon: item.icon ?? null });
      }
    }
    if (idsNeedingBaseline.length > 0) {
      try {
        await ensureItemsExist(supabase, idsNeedingBaseline, fallbacks);
      } catch (e) {
        console.error("ensureItemsExist failed during gear sync:", e);
      }
    }

    const { error } = await supabase
      .from("equipped_gear")
      .upsert(gearRows, { onConflict: "character_id,slot" });
    if (error) throw new Error(error.message);
  }

  if (emptySlots.length > 0) {
    const { error } = await supabase
      .from("equipped_gear")
      .delete()
      .eq("character_id", characterId)
      .in("slot", emptySlots);
    if (error) throw new Error(error.message);
  }

  // 4b. Bag/bank contents - only wearable gear is remembered per character
  //     (above, lib/heldGear.ts). Everything is fed through the item database
  //     pipeline so items get real data as soon as ANYONE's seen carrying
  //     them, not only once someone's actually worn them. Same
  //     "live tooltip always wins" rule as gear.
  for (const item of parsed.bagItems ?? []) {
    if (item.id == null) continue;
    try {
      if (item.tooltip && item.tooltip.length > 0) {
        await applyLiveObservation(supabase, item.id, {
          name: item.name,
          color: item.color ?? null,
          icon: item.icon ?? null,
          tooltip: item.tooltip,
        });
      } else {
        await ensureItemsExist(
          supabase,
          [item.id],
          new Map([[item.id, { name: item.name, icon: item.icon ?? null }]])
        );
      }
    } catch (e) {
      // Never let one bad bag item block the rest of the sync.
      console.error(`bag item sync failed for item ${item.id}:`, e);
    }
  }

  // 5. Talents - only nodes the addon already resolved a name and tree for
  //    get written into the planner. Unresolved ones stay reference-only.
  const talentApplied: string[] = [];
  const talentUnknown: string[] = [];
  const syncedTalents = new Set<string>();
  let talentsFailed = false; // then what's on file can't be judged
  for (const cfg of parsed.traits?.configs ?? []) {
    for (const node of cfg.nodes) {
      if (node.name && node.tree) {
        const { error } = await supabase.from("character_talents").upsert(
          {
            character_id: characterId,
            slot: activeSpec,
            tree: node.tree,
            talent: node.name,
            rank: node.rank,
          },
          { onConflict: "character_id,slot,tree,talent" }
        );
        if (error) talentsFailed = true;
        else {
          syncedTalents.add(`${node.tree}|${node.name}`);
          talentApplied.push(`${node.name} ${node.rank}/${node.maxRank ?? node.rank}`);
        }
      } else {
        talentUnknown.push(
          `entryID ${node.entryID ?? "?"} (${node.rank}/${node.maxRank ?? node.rank})`
        );
      }
    }
  }

  // A respec leaves the old talents behind (they aren't in the sync, so the
  // upserts above never touch them), and the build adds up to more points
  // than a character can have. When that happens, whatever the game didn't
  // just report goes (2026-12-23: Headshock had 97 points on file).
  if (syncedTalents.size > 0 && !talentsFailed && talentUnknown.length === 0) {
    const { data: onFile } = await supabase
      .from("character_talents")
      .select("tree, talent, rank")
      .eq("character_id", characterId)
      .eq("slot", activeSpec);
    const total = (onFile ?? []).reduce((n, r) => n + (r.rank ?? 0), 0);
    if (total > MAX_POINTS || (parsed.basic?.level && total > pointsForLevel(parsed.basic.level))) {
      for (const r of onFile ?? []) {
        if (syncedTalents.has(`${r.tree}|${r.talent}`)) continue;
        const { error } = await supabase
          .from("character_talents")
          .delete()
          .eq("character_id", characterId)
          .eq("slot", activeSpec)
          .eq("tree", r.tree)
          .eq("talent", r.talent);
        if (error) console.error("old talent not removed:", error.message);
      }
    }
  }

  // 6. Legacy perks bought in game (addon 1.9.18+). Each tree the addon
  //    could read replaces what's on file for that tree, so a perk bought
  //    or unlearned in game shows on the Legacy page after the next sync;
  //    a tree it couldn't read keeps what the planner had. The trees'
  //    Legacy Points (spent + unspent) become the account's total.
  const legacyTrees = (parsed.legacyPerks?.trees ?? []).filter(
    (t) => t.read && typeof t.name === "string" && t.name !== ""
  );
  for (const tree of legacyTrees) {
    try {
      const ranks = new Map<string, number>();
      for (const p of tree.perks ?? []) {
        if (typeof p.name === "string" && p.name !== "" && Number(p.rank) > 0) {
          ranks.set(p.name, Math.max(ranks.get(p.name) ?? 0, Math.floor(Number(p.rank))));
        }
      }
      const { error: clearError } = await supabase
        .from("character_legacy")
        .delete()
        .eq("character_id", characterId)
        .eq("tree", tree.name);
      if (clearError) throw clearError;
      if (ranks.size > 0) {
        const { error } = await supabase.from("character_legacy").upsert(
          [...ranks].map(([perk, rank]) => ({ character_id: characterId, tree: tree.name, perk, rank })),
          { onConflict: "character_id,tree,perk" }
        );
        if (error) throw error;
      }
    } catch (err) {
      console.warn(`legacy perk sync failed for ${tree.name}:`, err);
    }
  }
  const legacyPoints = parsed.legacyPerks?.points;
  if (before.user_id && legacyPoints && legacyTrees.length > 0) {
    const total = Number(legacyPoints.spent ?? 0) + Number(legacyPoints.unspent ?? 0);
    // Legacy points only ever grow, and an alt's old saved file (last
    // logged in weeks ago) still holds the total from back then, so a sync
    // only raises the account's total (2026-12-05, "why does my legacy
    // points say 1?": two alts' Nov 23 files said 1, the account has 10)
    if (Number.isFinite(total) && total >= 0) {
      const { data: prof } = await supabase.from("profiles").select("legacy_points").eq("id", before.user_id).maybeSingle();
      const next = Math.min(LEGACY_CAP, Math.floor(total));
      if (next > Number(prof?.legacy_points ?? 0)) {
        const { error } = await supabase
          .from("profiles")
          .update({ legacy_points: next })
          .eq("id", before.user_id);
        if (error) console.warn("legacy point sync failed:", error);
      }
    }
  }

  // PvP kills and deaths (addon 1.9.5+) - only entries not posted yet
  if (Array.isArray(parsed.pvpEvents) && parsed.pvpEvents.length > 0) {
    try {
      await logPvpEvents(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        parsed.pvpEvents
      );
    } catch (err) {
      console.warn("logPvpEvents failed:", err);
    }
  }

  // Auction House sales and purchases of 50g+ (addon 1.9.5+)
  if (Array.isArray(parsed.auctionEvents) && parsed.auctionEvents.length > 0) {
    try {
      await logAuctionEvents(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        parsed.auctionEvents
      );
    } catch (err) {
      console.warn("logAuctionEvents failed:", err);
    }
  }

  // Finished duels, with a running record per opponent (addon 1.9.5+)
  if (Array.isArray(parsed.duelEvents) && parsed.duelEvents.length > 0) {
    try {
      await logDuelEvents(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        parsed.duelEvents
      );
    } catch (err) {
      console.warn("logDuelEvents failed:", err);
    }
  }

  // New mounts (addon 1.9.35+)
  if (Array.isArray(parsed.mountEvents) && parsed.mountEvents.length > 0) {
    try {
      await logNewMounts(supabase, { id: characterId, userId: before.user_id, name: before.name }, parsed.mountEvents);
    } catch (err) {
      console.warn("logNewMounts failed:", err);
    }
  }

  // Epic+ items won, looted, crafted and traded (addon 1.9.5+)
  if (Array.isArray(parsed.itemEvents) && parsed.itemEvents.length > 0) {
    try {
      await logItemEvents(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        parsed.itemEvents
      );
    } catch (err) {
      console.warn("logItemEvents failed:", err);
    }
  }

  // Reputations (addon 1.9.2+) - the export is the whole pane, so it
  // replaces what's on file: upsert every faction, then drop any that
  // are no longer listed.
  if (Array.isArray(parsed.reputations) && parsed.reputations.length > 0) {
    const now = new Date().toISOString();
    // Standings before this sync, for reputation milestones
    // (lib/activityExtras.ts)
    const { data: previousRepRows } = await supabase
      .from("character_reputations")
      .select("name, standing")
      .eq("character_id", characterId);
    const previousStandings = new Map<string, number>(
      (previousRepRows ?? []).map((r: { name: string; standing: number }) => [r.name, r.standing])
    );
    const byName = new Map<string, NonNullable<ParsedExport["reputations"]>[number]>();
    for (const rep of parsed.reputations) {
      if (rep?.name && typeof rep.standing === "number") byName.set(rep.name, rep);
    }
    const reputationRows = [...byName.values()].map((rep) => ({
      character_id: characterId,
      user_id: before.user_id,
      faction_id: typeof rep.id === "number" ? rep.id : null,
      name: rep.name,
      header: rep.header ?? null,
      standing: rep.standing,
      standing_label: rep.standingLabel ?? null,
      value: Math.max(0, Math.round(rep.value ?? 0)),
      max: Math.max(0, Math.round(rep.max ?? 0)),
      updated_at: now,
    }));
    if (reputationRows.length > 0) {
      const { error } = await supabase
        .from("character_reputations")
        .upsert(reputationRows, { onConflict: "character_id,name" });
      if (error) throw new Error(error.message);
      await supabase
        .from("character_reputations")
        .delete()
        .eq("character_id", characterId)
        .lt("updated_at", now);
    }
    try {
      await logReputationMilestones(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        previousStandings,
        [...byName.values()]
      );
    } catch (err) {
      console.warn("logReputationMilestones failed:", err);
    }
  }

  // 6. Statistics pane data - whatever the addon reports this sync fully
  //    replaces what's on file for those stat IDs, one upsert per exported
  //    stat, keyed on (character_id, stat_id).
  if (parsed.statistics && parsed.statistics.length > 0) {
    // Every statistic as it stood BEFORE this sync - for the statistic
    // history (lib/statHistory.ts) and first dungeon/raid clears
    // (lib/activityExtras.ts). Read before the upsert below overwrites it.
    const { data: previousStatRows } = await supabase
      .from("character_statistics")
      .select("stat_id, value, updated_at")
      .eq("character_id", characterId);
    const previousStats = new Map<number, StoredStat>(
      (previousStatRows ?? []).map((r: { stat_id: number; value: string; updated_at: string | null }) => [
        r.stat_id,
        { value: r.value, updated_at: r.updated_at },
      ])
    );

    const statisticRows = parsed.statistics.map((s) => ({
      character_id: characterId,
      user_id: before.user_id,
      stat_id: s.id,
      category: s.category,
      name: s.name,
      value: s.value,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from("character_statistics")
      .upsert(statisticRows, { onConflict: "character_id,stat_id" });
    if (error) throw new Error(error.message);

    try {
      await recordStatHistory(
        supabase,
        { id: characterId, userId: before.user_id },
        previousStats,
        parsed.statistics,
        parsed.statTimes
      );
    } catch (err) {
      console.warn("recordStatHistory failed:", err);
    }
    try {
      await logFirstBossKills(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        new Map([...previousStats].map(([id, s]) => [id, s.value])),
        parsed.statistics,
        parsed.statTimes,
        parsed.bossGroups
      );
    } catch (err) {
      console.warn("logFirstBossKills failed:", err);
    }
    try {
      await logInstanceClears(
        supabase,
        { id: characterId, userId: before.user_id, name: before.name },
        parsed.statistics,
        parsed.bossGroups
      );
    } catch (err) {
      console.warn("logInstanceClears failed:", err);
    }

    // Statistics-based badges (2026-09-25 rework, expanded 2026-09-25) - the
    // tiered achievements that used to be sourced from ad-hoc fields this
    // site tracked itself (a live gold balance, a hand-rolled equipped-Epic
    // counter) are now sourced from the game's own Statistics pane data
    // instead, plus a growing set of combined-stat badges (Well Supplied,
    // Wayfarer, Social Butterfly) that add several related raw stats into
    // one meaningful counter. TIER_COUNTERS in achievements.ts is the one
    // place that says which raw stat(s) feed which badge - shared with the
    // leaderboards page, so the two can never disagree about what a badge
    // actually measures. "recipes" is the one exception (computed from
    // character_professions above, not from Statistics), so it's skipped
    // here and awarded separately.
    for (const kind of TIERED_ACHIEVEMENT_KINDS) {
      if (kind === "recipes") continue;
      const value = computeCounter(kind, parsed.statistics);
      if (value <= 0) continue;
      const tier = await awardTier(supabase, characterId, kind, value);
      if (tier) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "achievement_earned",
          achievement_kind: kind,
          achievement_tier: tier,
          message: tierMessage(kind, before.name, tier),
        });
      }
    }

    // Riding: a post when it's learned, and a badge. The post is the news,
    // so the badge doesn't make another.
    const riding = Number(parsed.statistics.find((s) => s.id === RIDING_STAT)?.value);
    if (riding > 0) {
      const at = statTime(parsed.statTimes, RIDING_STAT);
      const seenBefore = previousStats.get(RIDING_STAT)?.value;
      try {
        await logRiding(supabase, { id: characterId, userId: before.user_id, name: before.name }, seenBefore, riding, at);
      } catch (err) {
        console.warn("logRiding failed:", err);
      }
      for (const b of RIDING_BADGES)
        if (riding >= b.skill) await awardAchievement(supabase, characterId, b.kind, seenBefore !== undefined && (Number(seenBefore) || 0) < b.skill ? at ?? undefined : undefined);
    }

    // One-off "personality badges" - a single threshold on one specific
    // Social-pane stat (separate from the combined "social" counter above,
    // which feeds Social Butterfly). Same silent-skip-if-never-recorded
    // behavior as everything else here.
    for (const badge of PERSONALITY_BADGES) {
      const row = parsed.statistics.find(
        (s) => s.category === badge.category && s.name === badge.name
      );
      if (!row) continue;
      const n = Number(row.value.replace(/,/g, ""));
      if (!Number.isFinite(n) || n < badge.threshold) continue;
      const earned = await awardAchievement(supabase, characterId, badge.kind);
      if (earned) {
        events.push({
          character_id: characterId,
          user_id: before.user_id,
          kind: "achievement_earned",
          achievement_kind: badge.kind,
          achievement_tier: null,
          message: ACHIEVEMENT_MESSAGE[badge.kind](before.name),
        });
      }
    }
  }

  // Legacy Challenges - the real Blizzard Achievements pane (see the
  // ParsedExport.legacyAchievements comment above). Account-wide, not
  // per-character (2026-09-27 rework) - completion state is the same
  // regardless of which character on the account is logged in when you
  // sync, so this upserts into account_legacy_achievements keyed on
  // (user_id, achievement_id) rather than the old per-character table
  // (character_legacy_achievements, now unused - see
  // sql/items-migration-25.sql).
  //
  // Split into two tables (2026-10-03, Jordan's request - see
  // sql/legacy-achievement-shared-reference.sql): category/name/description/
  // icon/points/ui_points are Blizzard GAME CONSTANTS, identical for every
  // player, not per-account data - a sync from ANY account writes them into
  // the single shared legacy_achievement_definitions table. Only
  // completed/criteria actually vary per account, so only those go into
  // account_legacy_achievements. This also fixes the one bug this split
  // could have made worse: a bad/incomplete sync (like the staging test
  // script that polluted a real account - see
  // sql/cleanup-staging-test-pollution.sql) now can't corrupt what every
  // OTHER account sees as the achievement's name/icon/points, only that
  // one account's own completion state.
  //
  // ui_points keeps the same careful handling as before this split, just
  // applied to the shared table instead of a per-account one: it comes from
  // the addon's passive UI scan (see scanLegacyPointsFromUI), cached in
  // WFTSyncDB - which is SavedVariablesPerCharacter, NOT shared across
  // alts or accounts. So most syncs report `uiPoints: undefined` for most
  // achievements (whichever ones that character/account hasn't browsed in
  // the Legacy Challenges panel yet), and a sync like that must never
  // overwrite a ui_points value some OTHER account's character already
  // captured. Achievements with a real captured value this sync go through
  // one upsert that includes ui_points (so a newly discovered value does get
  // written, and now benefits every account, not just this one); achievements
  // with no value this sync go through a separate upsert that omits the
  // ui_points key entirely, so Postgres's ON CONFLICT DO UPDATE simply never
  // touches that column and whatever's already recorded (by anyone) stays
  // exactly as it was.
  // LEGACY_ACHIEVEMENT_TEST_ID_FLOOR (2026-10-03) - real Blizzard achievement
  // IDs on this server are confirmed well under this (111 achievements
  // total, see the comment on ParsedExport.legacyAchievements above).
  // scripts/staging-sync-test.ts's synthetic fixture deliberately uses IDs
  // >= 900000 so it can never collide with a real one. Before the shared-
  // reference split (sql/legacy-achievement-shared-reference.sql), running
  // that script against a throwaway account could only ever pollute that
  // one account's own rows - but legacy_achievement_definitions is shared by
  // every account, so a sync reporting a fake ID would now write a fake
  // "Synthetic Legacy Achievement N" entry into the ONE table every real
  // account's Legacy Challenges page reads from (this exact thing happened
  // 2026-10-03 - see sql/cleanup-shared-definitions-test-pollution.sql).
  // Filtering any ID at or past this floor out of EVERY sync, for everyone,
  // not just a special-cased test account, makes that structurally
  // impossible from here on - at the cost of staging-sync-test.ts no longer
  // being able to exercise the Legacy Challenges part of a sync at all.
  const LEGACY_ACHIEVEMENT_TEST_ID_FLOOR = 900000;
  const realLegacyAchievements = (parsed.legacyAchievements ?? []).filter(
    (a) => a.id < LEGACY_ACHIEVEMENT_TEST_ID_FLOOR
  );

  if (realLegacyAchievements.length > 0) {
    // Newly-completed detection (2026-10-03, "I want this" - logging Legacy
    // Challenge completions to the Activity feed) - reads whatever's on file
    // for THIS account's own completion state before the upsert below
    // overwrites it, same "before"/"after" comparison shape as the level-up
    // detection earlier in this function. Only an achievement that flips
    // false/never-seen -> true this sync counts as "newly completed" - a
    // sync that just re-reports an already-completed achievement (which
    // happens on every sync, since the addon exports the full list each
    // time) must not re-log it.
    const { data: previousLegacyRows } = await supabase
      .from("account_legacy_achievements")
      .select("achievement_id, completed, completed_at, criteria")
      .eq("user_id", before.user_id)
      .in(
        "achievement_id",
        realLegacyAchievements.map((a) => a.id)
      );
    const previousRows = (previousLegacyRows ?? []) as {
      achievement_id: number;
      completed: boolean;
      completed_at: string | null;
      criteria: { text?: string; completed?: boolean }[] | null;
    }[];
    // Challenges can't be un-earned, so a sync never takes one back
    // (2026-12-03): the tray syncs every character's saved file, and an
    // old file from a character not played in a while (Nov 23 data with
    // 2 of 111 done) kept overwriting a newer one (11 of 111 done).
    const previousCriteriaDone = new Map(
      previousRows.map((r) => [
        r.achievement_id,
        new Set((Array.isArray(r.criteria) ? r.criteria : []).filter((c) => c?.completed).map((c) => String(c.text))),
      ])
    );
    const previouslyCompleted = new Set(previousRows.filter((r) => r.completed).map((r) => r.achievement_id));
    const previouslyDated = new Set(previousRows.filter((r) => r.completed_at).map((r) => r.achievement_id));
    const newlyCompleted = realLegacyAchievements.filter((a) => a.completed && !previouslyCompleted.has(a.id));

    // icon joins ui_points as a "don't overwrite a known value with a blank
    // one" field (2026-10-03, "annoying cause icons worked before" - real
    // syncs turned out to sometimes report no icon for an achievement even
    // though a previous sync DID capture a real one, same opportunistic
    // shape as ui_points, just never given the same protection). Before
    // this fix, every sync unconditionally wrote `icon: a.icon ?? null`,
    // so a sync with no icon this time would blank out a good one from
    // before - exactly what sql/legacy-achievement-shared-reference.sql's
    // own Step 2 did when it unconditionally preferred one account's data
    // as "the baseline" (`icon = EXCLUDED.icon`, no COALESCE, unlike that
    // same migration's own ui_points column right next to it). That
    // migration already ran and account_legacy_achievements' old icon
    // column is gone (Step 4), so whatever it wiped can't be recovered
    // from the database - only a future sync that actually reports a real
    // icon can refill it, and this fix is what makes that refill stick
    // instead of getting blanked out again by the next sync that doesn't
    // have it. category/name/description/points are left as "always
    // overwrite" (unchanged) - no evidence yet that those have the same
    // sometimes-missing problem icon turned out to have.
    const definitionRow = (a: NonNullable<ParsedExport["legacyAchievements"]>[number]) => ({
      achievement_id: a.id,
      category: a.category,
      name: a.name,
      description: a.description ?? null,
      points: a.points ?? null,
      updated_at: new Date().toISOString(),
    });

    const bucketKey = (a: NonNullable<ParsedExport["legacyAchievements"]>[number]) =>
      `${a.icon != null ? 1 : 0}:${typeof a.uiPoints === "number" ? 1 : 0}`;

    const buckets = new Map<string, NonNullable<ParsedExport["legacyAchievements"]>>();
    for (const a of realLegacyAchievements) {
      const key = bucketKey(a);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(a);
    }

    for (const [key, group] of buckets) {
      const [hasIcon, hasUiPoints] = key.split(":").map((v) => v === "1");
      const rows = group.map((a) => ({
        ...definitionRow(a),
        ...(hasIcon ? { icon: a.icon } : {}),
        ...(hasUiPoints ? { ui_points: a.uiPoints } : {}),
      }));
      const { error } = await supabase
        .from("legacy_achievement_definitions")
        .upsert(rows, { onConflict: "achievement_id" });
      if (error) throw new Error(error.message);
    }

    // completionRows is also filtered to realLegacyAchievements, not just
    // the definitions above - account_legacy_achievements.achievement_id now
    // has a foreign key into legacy_achievement_definitions (see the
    // shared-reference migration), so writing a completion row for a fake ID
    // that was never allowed to get a definition would just fail the sync
    // with a foreign-key error instead of silently succeeding.
    // completed_at (2026-11-05) is only written when the addon actually
    // reports a date (1.9.2+), in a separate upsert, so an older addon's
    // sync never blanks out a date a newer one already recorded.
    const completionRow = (a: NonNullable<ParsedExport["legacyAchievements"]>[number]) => {
      const doneBefore = previousCriteriaDone.get(a.id);
      const criteria =
        a.criteria && a.criteria.length > 0
          ? a.criteria.map((c) => (!c.completed && doneBefore?.has(String(c.text)) ? { ...c, completed: true } : c))
          : null;
      return {
        user_id: before.user_id,
        achievement_id: a.id,
        completed: a.completed || previouslyCompleted.has(a.id),
        criteria,
        updated_at: new Date().toISOString(),
      };
    };
    const dated = realLegacyAchievements.filter((a) => a.completed && gameDateToTimestamp(a.completedDate));
    const undated = realLegacyAchievements.filter((a) => !dated.includes(a));

    // Class level challenges ("Reach level 60 for the first time on a
    // Paladin") happen the moment that level is reached (2026-12-18, "all 3
    // should be same time"). The game only gives a date, so these take the
    // exact time of that class's first "reached level N" on this account
    // when it falls within a day and a half of the game's date.
    const exactLegacyTime = new Map<number, string>();
    try {
      const classLevel = (a: (typeof dated)[number]) => {
        const m = (a.description ?? "").match(/^Reach level (\d+) for the first time on an? ([A-Za-z]+)\.?$/i);
        return m && m[2].toLowerCase() === (a.category ?? "").toLowerCase()
          ? { level: Number(m[1]), cls: m[2].toLowerCase() }
          : null;
      };
      const wanted = dated.filter((a) => classLevel(a));
      if (wanted.length > 0) {
        const { data: accountChars } = await supabase
          .from("characters")
          .select("id, class")
          .eq("user_id", before.user_id);
        const classOf = new Map((accountChars ?? []).map((c) => [c.id as string, String(c.class ?? "").toLowerCase()]));
        const { data: levelRows } = await supabase
          .from("activity_log")
          .select("character_id, label, created_at")
          .eq("kind", "level_up")
          .in("character_id", [...classOf.keys()]);
        const thisClass = String(parsed.basic?.class ?? classOf.get(characterId) ?? "").toLowerCase();
        for (const a of wanted) {
          const { level, cls } = classLevel(a)!;
          const day = Date.parse(gameDateToTimestamp(a.completedDate)!);
          const times: number[] = [];
          const own = parsed.levelTimes?.[String(level)]?.t;
          if (thisClass === cls && typeof own === "number" && own > 0) times.push(own * 1000);
          const label = new RegExp(`reached level ${level}(?!\\d)`);
          for (const r of levelRows ?? []) {
            if (classOf.get(r.character_id as string) === cls && label.test(String(r.label))) {
              times.push(Date.parse(String(r.created_at)));
            }
          }
          const near = times.filter((t) => Number.isFinite(t) && Math.abs(t - day) <= 36 * 60 * 60 * 1000);
          if (near.length > 0) exactLegacyTime.set(a.id, new Date(Math.min(...near)).toISOString());
        }
      }
    } catch {
      // ignored on purpose - the game's date is used instead
    }
    const legacyWhen = (a: (typeof dated)[number]) => exactLegacyTime.get(a.id) ?? gameDateToTimestamp(a.completedDate);
    for (const [group, withDate] of [
      [dated, true],
      [undated, false],
    ] as const) {
      if (group.length === 0) continue;
      const rows = group.map((a) => ({
        ...completionRow(a),
        ...(withDate ? { completed_at: legacyWhen(a) } : {}),
      }));
      const { error: completionError } = await supabase
        .from("account_legacy_achievements")
        .upsert(rows, { onConflict: "user_id,achievement_id" });
      if (completionError) throw new Error(completionError.message);
    }

    // Challenges logged to the activity feed BEFORE the addon sent dates
    // were stamped with whatever sync first noticed them - move those
    // entries back to the day they really happened, the first time a date
    // turns up for them. Best-effort, never blocks the sync.
    // Also when a class level challenge's exact time turns up later (its
    // level-up synced after the challenge did).
    const previousAt = new Map(previousRows.map((r) => [r.achievement_id, r.completed_at]));
    for (const a of dated) {
      if (!previouslyCompleted.has(a.id)) continue;
      const when = legacyWhen(a)!;
      const prevAt = previousAt.get(a.id);
      if (previouslyDated.has(a.id) && !(exactLegacyTime.has(a.id) && prevAt && Date.parse(prevAt) !== Date.parse(when))) continue;
      const label = `Completed Legacy Challenge: ${a.name}`;
      try {
        await supabase
          .from("activity_log")
          .update({ created_at: when })
          .eq("user_id", before.user_id)
          .eq("kind", "legacy_completed")
          .eq("label", label);
        await supabase
          .from("activity_events")
          .update({ created_at: when })
          .eq("user_id", before.user_id)
          .eq("kind", "legacy_completed")
          .eq("message", label);
      } catch {
        // ignored on purpose
      }
    }

    // Both activity feeds (2026-10-03, "we should add it to the other
    // activity feeds") - pushed into the shared `events` array like every
    // other kind above, instead of a standalone `logActivity`-only loop, so
    // this flows through the SAME code at the bottom of this function that
    // already inserts into the old `activity_events` table AND mirrors into
    // the new `activity_log` table. That also means it's only logged ONCE to
    // `activity_log` (via the mirror loop below) - not here too, which would
    // have double-logged it there. See sql/activity-events-legacy-completed.sql
    // for widening activity_events.kind's CHECK constraint to allow this
    // value - this repo doesn't have that table's original constraint
    // definition on hand, so that migration drops it rather than guessing at
    // a replacement (see that file's own comment). Legacy Challenges are
    // account-wide, not per-character (same reasoning as the account
    // achievements below), so these log with no character attached.
    for (const achievement of newlyCompleted) {
      events.push({
        character_id: null,
        user_id: before.user_id,
        kind: "legacy_completed",
        message: `Completed Legacy Challenge: ${achievement.name}`,
        // The real day it was done, when the addon reports it (1.9.2+)
        created_at: (achievement.completed ? legacyWhen(achievement) : gameDateToTimestamp(achievement.completedDate)) ?? undefined,
      });
    }
  }

  // Account-wide achievements - re-checked on every sync since any of the
  // updates above (level, gold, professions) could be what tips the
  // account over a threshold. Reads the account's current state fresh
  // rather than trying to track it incrementally, so it's safe even if a
  // sync only ever touches one character at a time. These have no single
  // character to attach to, so they post to the feed with a null
  // character_id (same as the Legacy-point event on the Dashboard).
  try {
    const accountMessages = await checkAccountAchievements(supabase, before.user_id);
    for (const message of accountMessages) {
      events.push({
        character_id: null,
        user_id: before.user_id,
        kind: "achievement_earned",
        message,
      });
    }
  } catch {
    // ignored on purpose - never blocks the sync itself
  }

  // First sync wrap-up (see isFirstSync at the top): everything this
  // character earned in this sync was really earned at some unknown time
  // before tracking started. Its badges are flagged backfilled (shown as
  // "before tracking", left out of "recent" lists) except the two whose
  // dates ARE real (created / founding member), and the per-character
  // events are swapped for one summary line. Account-wide events stay -
  // Legacy Challenges carry their real dates.
  if (isFirstSync) {
    try {
      await supabase
        .from("achievements")
        .update({
          backfilled: true,
          tier_copper_at: null,
          tier_silver_at: null,
          tier_gold_at: null,
          tier_platinum_at: null,
        })
        .eq("character_id", characterId)
        .not("kind", "in", "(character_created,founding_member)");
    } catch {
      // ignored on purpose
    }

    const caughtUp = events.filter(
      (e) =>
        e.character_id === characterId &&
        e.achievement_kind !== "character_created" &&
        e.achievement_kind !== "founding_member"
    );
    if (caughtUp.length > 0 || typeof parsed.basic?.level === "number") {
      const kept = events.filter((e) => !caughtUp.includes(e));
      const level = typeof parsed.basic?.level === "number" ? parsed.basic.level : before.level;
      const badges = caughtUp.filter((e) => e.kind === "achievement_earned").length;
      events.length = 0;
      events.push(...kept, {
        character_id: characterId,
        user_id: before.user_id,
        kind: "level_up",
        message:
          `${before.name} started syncing at level ${level}` +
          (badges > 0 ? ` - ${badges} earlier badge${badges === 1 ? "" : "s"} caught up` : ""),
      });
    }
  }

  // Best-effort - a failure to log an activity event should never break
  // the sync itself, so this is never allowed to throw.
  if (events.length > 0) {
    // Every row gets an explicit created_at (a real past date where known,
    // otherwise now) - a bulk insert where only some rows set it would send
    // null for the rest.
    const syncedAt = new Date().toISOString();
    for (const e of events) e.created_at = e.created_at ?? syncedAt;
    try {
      await supabase.from("activity_events").insert(events);
    } catch {
      // ignored on purpose
    }

    // Site-wide Activity Log mirror (2026-10-03, Settings/Notifications work)
    // - every event already built above for the OLD per-account
    // `activity_events` table gets mirrored into the NEW global `activity_log`
    // table (sql/activity-log.sql) that the Activity page and the Settings
    // "highlight" toggles actually read from. Reusing `events` verbatim
    // means the two logs can never disagree about what happened on this
    // sync - nothing here is recomputed. An account-wide achievement (no
    // single character - `character_id: null`) is relabeled
    // "account_achievement_earned" here specifically so the Notifications
    // toggle can tell the two apart; the OLD activity_events table's `kind`
    // column is untouched (still just "achievement_earned" there) since its
    // own schema was never designed to distinguish the two and isn't being
    // changed now. logActivity is fire-and-forget by design (see its own
    // comment), so a flood of events from one sync can't slow it down or
    // fail it.
    for (const event of events) {
      const activityLogKind =
        event.kind === "achievement_earned" && event.character_id === null
          ? "account_achievement_earned"
          : event.kind;
      void logActivity(supabase, {
        userId: event.user_id,
        characterId: event.character_id,
        characterName: event.character_id ? before.name : null,
        kind: activityLogKind,
        label: event.message,
        createdAt: event.created_at,
        achievementKind: event.achievement_kind ?? null,
        achievementTier: event.achievement_tier ?? null,
      });
    }
  }

  return {
    gearChanges: gearRows.map((r) => `${r.slot}: ${r.item_name}`),
    talentApplied,
    talentUnknown,
  };
}