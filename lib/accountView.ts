import { withoutGoldAmounts } from "./goldStats";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAchievementItems, type AchievementBoardItem } from "../app/achievementBoard";
import {
  TIERED_ACHIEVEMENT_KINDS,
  tierLabel,
  type AchievementTier,
  type TieredAchievementKind,
} from "./achievements";
import { FLAT_ACHIEVEMENT_NAME } from "./achievementCategories";
import {
  computeAccountBadgeProgress,
  computeAccountBadgeBreakdown,
  ACCOUNT_ACHIEVEMENT_BADGES,
  type AccountAchievementKind,
  type AccountBadgeBreakdownLine,
} from "./accountAchievements";
import { loadBadgeIconOverrides, type BadgeIconOverrides } from "./badgeIconOverrides";
import { normalizeLootStats, type LootStats } from "./lootStats";

// Shared account-overview data loading (2026-09-30, split out of
// app/account/page.tsx when "how do we see other players account pages?"
// turned into building a public account view). Both places that show an
// account overview need the EXACT same fetch + computation:
//  - app/account/page.tsx - your own account, fetched client-side with the
//    browser's RLS-scoped supabase client (`supabase` from lib/supabase).
//  - app/account/[userId]/page.tsx - someone else's account, fetched
//    SERVER-side with supabaseAdmin (lib/supabaseAdmin), because RLS on
//    `characters`/`achievements`/etc. otherwise only lets a user read their
//    own rows (see the "only your own characters show up here" comment in
//    items/ItemSearch.tsx - same restriction applies here for anyone else's
//    account, so a plain browser query for another user's data would just
//    come back empty rather than actually showing their overview).
// Passing in whichever client to use (rather than importing one fixed
// client here) is what lets one function serve both call sites without
// duplicating the merge/label logic a second time and risking it drifting.

export type CharacterRow = {
  id: string;
  name: string;
  level: number;
  class: string;
  race: string;
  character_type: string;
  time_played_hours: number | null;
  money_copper: number | null;
  // PvP rank (2026-10-03) - see lib/importLogic.ts's ParsedExport.pvpRank
  // comment. Null until the player's opened the in-game PvP panel at least
  // once.
  top_pvp_rank: number | null;
  // Character Settings (2026-10-03, sql/account-settings.sql) - `hidden`
  // means "don't show this character anywhere public" (filtered out here via
  // loadAccountViewData's `includeHidden` param, and separately in every
  // other public listing query - see items/page.tsx, friends-page.tsx,
  // crafting/crafting-page.tsx, lib/leaderboards.ts, lib/accountStatistics.ts
  // for the matching `.eq("hidden", false)`/`!inner` filters). This is
  // application-level filtering, not RLS - see the Settings SQL migration's
  // own header comment for why.
  hidden: boolean;
  // Whether this character's numbers count toward the Account Statistics
  // page's aggregated totals (lib/accountStatistics.ts) - separate from
  // `hidden`: a character can still show its own stats tab while being
  // excluded from the combined total (e.g. a test/twink character).
  include_in_statistics: boolean;
};

type AchievementRowDB = {
  character_id: string;
  kind: string;
  tier: AchievementTier | null;
  earned_at: string | null;
  backfilled?: boolean | null;
  tier_copper_at?: string | null;
  tier_silver_at?: string | null;
  tier_gold_at?: string | null;
  tier_platinum_at?: string | null;
};
type StatRow = { character_id: string; category: string; name: string; value: string };
// Showcase feature (2026-10-03, "character showcase section, a favourite
// statistic... favourite achievement... and an item showcase") - only the
// fields FavoriteItemCard/AccountView actually need to display one picked
// item, not GearCard's full equipped-gear shape.
export type EquippedGearRow = {
  character_id: string;
  slot: string;
  item_name: string | null;
  item_link: string | null;
  item_id: number | null;
  item_quality: string | null;
  item_icon: string | null;
  tooltip: string[] | null;
};
// profession/skill added (2026-10-03) alongside the existing recipes field
// - both now needed here since computeAccountBadgeProgress's Master of All
// Trades fraction wants the same maxed-skill-count the award check uses,
// not just recipes (which only feeds Completionist/recipes achievements).
type ProfessionRow = { character_id: string; profession: string; skill: number; recipes: unknown[] | null };
// Feeds both the separate Legacy Challenges summary (legacyEarned/
// legacyPoints below) and computeAccountBadgeProgress's "Legacy Complete"
// account badge fraction (see lib/accountAchievements.ts) - same rows, two
// different uses, so only fetched once.
type LegacyRow = { completed: boolean; ui_points: number | null };

export type RecentAchievement = {
  characterId: string;
  characterName: string;
  kind: string;
  tier: AchievementTier | null;
  earnedAt: string;
  label: string;
};

const TIERED_SET = new Set<string>(TIERED_ACHIEVEMENT_KINDS);

export function labelFor(kind: string): string {
  if (TIERED_SET.has(kind)) return tierLabel(kind as TieredAchievementKind);
  return FLAT_ACHIEVEMENT_NAME[kind as keyof typeof FLAT_ACHIEVEMENT_NAME] ?? kind;
}

// Rolls per-character AchievementBoardItem[] arrays up into one account-wide
// view: earned if ANY character has earned it, keeping whichever character's
// copy has the highest points (i.e. the highest tier reached) rather than
// summing across characters. ownerByKey remembers which character each
// merged item actually came from, so Featured Achievements can link to a
// character page where that achievement/progress genuinely exists.
export function mergeAccountItems(
  perCharacter: { characterId: string; items: AchievementBoardItem[] }[]
): { items: AchievementBoardItem[]; ownerByKey: Map<string, string> } {
  const byKey = new Map<string, AchievementBoardItem>();
  const ownerByKey = new Map<string, string>();
  for (const { characterId, items } of perCharacter) {
    for (const item of items) {
      const existing = byKey.get(item.key);
      if (!existing) {
        byKey.set(item.key, item);
        ownerByKey.set(item.key, characterId);
        continue;
      }
      const existingRatio =
        !existing.earned && existing.tiered && existing.nextThreshold
          ? (existing.value ?? 0) / existing.nextThreshold
          : -1;
      const ratio =
        !item.earned && item.tiered && item.nextThreshold ? (item.value ?? 0) / item.nextThreshold : -1;
      const better =
        item.points > existing.points || (item.points === existing.points && !item.earned && ratio > existingRatio);
      if (better) {
        byKey.set(item.key, item);
        ownerByKey.set(item.key, characterId);
      }
    }
  }
  return { items: Array.from(byKey.values()), ownerByKey };
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// Date and time, in the viewer's own time zone - e.g. "9 Nov 2026, 7:42 pm"
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export type AccountViewData = {
  found: boolean;
  userId: string;
  displayName: string;
  memberSince: string | null;
  avatarIcon: string | null;
  bannerStyle: string | null;
  motto: string | null;
  characters: CharacterRow[];
  mergedItems: AchievementBoardItem[];
  itemOwner: Map<string, string>;
  recent: RecentAchievement[];
  accountBadges: AccountAchievementKind[];
  // "X / Y" progress for whichever account badges reduce to one meaningful
  // fraction - see computeAccountBadgeProgress in accountAchievements.ts
  // for which ones and why. Absent entries (not every badge has one) mean
  // AccountBadgeTile falls back to its plain earned/not-earned display.
  accountBadgeProgress: Partial<Record<AccountAchievementKind, { value: number; target: number }>>;
  // Per-character/class/race/profession breakdown of what's feeding a
  // badge's progress (2026-10-03) - see computeAccountBadgeBreakdown in
  // accountAchievements.ts for which badges get one. Absent entries mean
  // AccountBadgeTile just shows the plain progress bar with no expandable
  // detail.
  accountBadgeBreakdown: Partial<Record<AccountAchievementKind, AccountBadgeBreakdownLine[]>>;
  legacyEarned: number;
  legacyPoints: number;
  // Admin-set per-badge icon overrides (the badge_icons table, edited from
  // /dev/badges) - 2026-10-03, so the Account Overview page's badges honor
  // the same overrides the Dashboard's AccountBadges panel already did (see
  // accountBadgeIconSrc in lib/accountAchievements.ts).
  iconOverrides: BadgeIconOverrides;
  // Showcase (2026-10-03) - four independently-optional picks, each null
  // until the owner sets it from the Edit Profile panel (see
  // sql/profile-showcase.sql for the backing profiles columns). Resolved
  // here rather than just handing back the raw IDs/strings so every reader
  // of AccountViewData (the owner's own page, and the public /account/
  // [userId] page) gets the same already-looked-up display data instead of
  // each re-implementing the lookup. A pick whose character/stat/item was
  // since deleted or renamed quietly resolves to null rather than showing
  // stale/broken data - same "fails soft" posture as the rest of this file.
  favoriteCharacter: CharacterRow | null;
  favoriteStatistic: { characterId: string; characterName: string; category: string; name: string; value: string } | null;
  favoriteAchievement:
    | { type: "character"; characterId: string; item: AchievementBoardItem }
    | { type: "account"; kind: AccountAchievementKind }
    | null;
  favoriteItem: { characterId: string; characterName: string; entry: EquippedGearRow } | null;
  // Loot & gathering counters per character (addon 1.9.20+, lib/lootStats.ts)
  lootByCharacter: { id: string; name: string; stats: LootStats }[];
  // Main Character Achievements (2026-10-03, "for character achievements
  // tab it should only track the character set as main") - the account's
  // overall achievement counts/cards used to be the ACCOUNT-WIDE merged
  // view (mergedItems above - highest tier reached by ANY character). That
  // stays available for anything that still wants it, but the Account
  // Overview/Continue Your Journey/Featured Achievements sections now show
  // ONE character's own achievements - whichever character has
  // character_type "Main" - not the merged best-of-roster view. null when
  // no character is currently marked Main (characters.character_type is set
  // from the addon export/Edit Character, not something this page can set).
  mainCharacter: CharacterRow | null;
  mainCharacterItems: AchievementBoardItem[];
};

// `client` is either the browser's RLS-scoped supabase client (viewing your
// OWN account) or supabaseAdmin (viewing someone ELSE's - see the big
// comment above for why that's necessary). `authCreatedAt` is passed in
// separately rather than looked up in here, because getting it needs a
// different call depending on which client this is: the owner's own session
// reads it off `supabase.auth.getUser()`, while a public/server lookup needs
// `supabaseAdmin.auth.admin.getUserById(userId)` instead - both are the
// caller's job, this function just displays whatever came back (or null).
export async function loadAccountViewData(
  client: SupabaseClient,
  userId: string,
  authCreatedAt: string | null,
  // Character Settings (2026-10-03) - whether to include characters the
  // owner has marked `hidden`. Defaults to false (exclude) so a caller that
  // forgets to pass this gets the SAFE behavior rather than accidentally
  // leaking a hidden character - the owner's own /account page is the one
  // place that explicitly passes true. Every other page using this function
  // (the public /account/[userId] overview, .../achievements,
  // .../statistics) is reachable by anyone, including when it's the owner
  // looking at their own account through that same public-shaped URL (there's
  // no per-page way to tell "is the viewer the owner" from a server
  // component here), so they all get the exclude-by-default behavior too -
  // a hidden character only shows up in full on your own /account page.
  includeHidden: boolean = false
): Promise<AccountViewData> {
  const [
    { data: profileRow },
    { data: characterRows },
    { data: accountAchievementRows },
    { data: legacyRows },
    { data: legacyDefinitionRows },
    iconOverrides,
  ] = await Promise.all([
    client
      .from("profiles")
      .select(
        "display_name, avatar_icon, banner_style, motto, favorite_character_id, favorite_statistic_character_id, favorite_statistic_category, favorite_statistic_name, favorite_achievement_type, favorite_achievement_character_id, favorite_achievement_kind, favorite_item_character_id, favorite_item_slot"
      )
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("characters")
      .select("id, name, level, class, race, character_type, time_played_hours, money_copper, top_pvp_rank, hidden, include_in_statistics")
      .eq("user_id", userId),
    client.from("account_achievements").select("kind").eq("user_id", userId),
    // Point values live in the shared legacy_achievement_definitions table
    // (since 2026-10-03); asking account_legacy_achievements for ui_points
    // failed the whole query and every account showed 0 Legacy Points.
    client.from("account_legacy_achievements").select("achievement_id, completed").eq("user_id", userId),
    client.from("legacy_achievement_definitions").select("achievement_id, ui_points"),
    // Not user-scoped - badge_icons is one global table of admin-set icon
    // swaps, the same overrides regardless of whose account page this is.
    loadBadgeIconOverrides(client),
  ]);

  const allChars = (characterRows ?? []) as CharacterRow[];
  // Filtered AFTER the fetch, not with an `.eq("hidden", false)` on the
  // query above - the owner's own call (includeHidden: true) needs the
  // unfiltered list, and filtering here keeps both cases going through the
  // exact same single query/shape rather than branching the select itself.
  const chars = includeHidden ? allChars : allChars.filter((c) => !c.hidden);
  const characterIds = chars.map((c) => c.id);
  const legacyPointsById = new Map(
    ((legacyDefinitionRows ?? []) as { achievement_id: number; ui_points: number | null }[]).map((d) => [d.achievement_id, d.ui_points])
  );
  const legacy: LegacyRow[] = ((legacyRows ?? []) as { achievement_id: number; completed: boolean }[]).map((r) => ({
    completed: r.completed,
    ui_points: legacyPointsById.get(r.achievement_id) ?? null,
  }));

  let mergedItems: AchievementBoardItem[] = [];
  let itemOwner = new Map<string, string>();
  let recent: RecentAchievement[] = [];
  let accountBadgeProgress: ReturnType<typeof computeAccountBadgeProgress> = {};
  let accountBadgeBreakdown: ReturnType<typeof computeAccountBadgeBreakdown> = {};
  let favoriteCharacter: CharacterRow | null = null;
  let favoriteStatistic: AccountViewData["favoriteStatistic"] = null;
  let favoriteAchievement: AccountViewData["favoriteAchievement"] = null;
  let favoriteItem: AccountViewData["favoriteItem"] = null;
  const mainCharacter = chars.find((c) => c.character_type === "Main") ?? null;
  let mainCharacterItems: AchievementBoardItem[] = [];

  if (characterIds.length > 0) {
    const [{ data: achievementRows }, { data: statRows }, { data: professionRows }, { data: gearRows }] = await Promise.all([
      client
        .from("achievements")
        .select("character_id, kind, tier, earned_at, backfilled, tier_copper_at, tier_silver_at, tier_gold_at, tier_platinum_at")
        .in("character_id", characterIds),
      client
        .from("character_statistics")
        .select("character_id, category, name, value")
        .in("character_id", characterIds),
      client
        .from("character_professions")
        .select("character_id, profession, skill, recipes")
        .in("character_id", characterIds),
      // Only fetched for the showcase's possible favorite-item pick, not
      // shown in bulk anywhere on the account page - same shape GearCard
      // reads on a character page, trimmed to what FavoriteItemCard needs.
      client
        .from("equipped_gear")
        .select("character_id, slot, item_name, item_link, item_id, item_quality, item_icon, tooltip")
        .in("character_id", characterIds),
    ]);

    const achRows = (achievementRows ?? []) as AchievementRowDB[];
    const stRows = (statRows ?? []) as StatRow[];
    const profRows = (professionRows ?? []) as ProfessionRow[];

    const achByChar = new Map<string, AchievementRowDB[]>();
    for (const a of achRows) {
      const list = achByChar.get(a.character_id) ?? [];
      list.push(a);
      achByChar.set(a.character_id, list);
    }
    const statsByChar = new Map<string, StatRow[]>();
    for (const s of stRows) {
      const list = statsByChar.get(s.character_id) ?? [];
      list.push(s);
      statsByChar.set(s.character_id, list);
    }
    const recipesByChar = new Map<string, number>();
    const cookingRecipesByChar = new Map<string, number>();
    const highestProfessionSkillByChar = new Map<string, number>();
    for (const p of profRows) {
      const count = Array.isArray(p.recipes) ? p.recipes.length : 0;
      recipesByChar.set(p.character_id, (recipesByChar.get(p.character_id) ?? 0) + count);
      if (p.profession?.toLowerCase() === "cooking") {
        cookingRecipesByChar.set(p.character_id, (cookingRecipesByChar.get(p.character_id) ?? 0) + count);
      }
      highestProfessionSkillByChar.set(
        p.character_id,
        Math.max(highestProfessionSkillByChar.get(p.character_id) ?? 0, p.skill ?? 0)
      );
    }

    const perCharacterItems = chars.map((c) => ({
      characterId: c.id,
      items: buildAchievementItems({
        achievementRows: achByChar.get(c.id) ?? [],
        statRows: statsByChar.get(c.id) ?? [],
        recipesCount: recipesByChar.get(c.id) ?? 0,
        cookingRecipesCount: cookingRecipesByChar.get(c.id) ?? 0,
        hoursPlayed: c.time_played_hours ?? 0,
        level: c.level,
        highestProfessionSkill: highestProfessionSkillByChar.get(c.id) ?? 0,
        topPvpRank: c.top_pvp_rank,
      }),
    }));
    const merged = mergeAccountItems(perCharacterItems);
    mergedItems = withoutGoldAmounts(merged.items);
    itemOwner = merged.ownerByKey;
    mainCharacterItems = mainCharacter
      ? withoutGoldAmounts(perCharacterItems.find((p) => p.characterId === mainCharacter.id)?.items ?? [])
      : [];

    // Same totalAchievementCount quirk checkAccountAchievements has -
    // every character's buildAchievementItems() call returns the same-
    // length list shape (it's not actually per-character), so just the
    // first character's count stands in for "total possible".
    const earnedAchievementCount = mergedItems.filter((i) => i.earned).length;
    const totalAchievementCount = perCharacterItems[0]?.items.length ?? 0;
    const pvpTopRankCharacterCount = new Set(
      achRows.filter((a) => a.kind === "top_pvp_rank").map((a) => a.character_id)
    ).size;
    accountBadgeProgress = computeAccountBadgeProgress({
      chars,
      professionRows: profRows,
      statRows: stRows,
      pvpTopRankCharacterCount,
      earnedAchievementCount,
      totalAchievementCount,
      legacyRows: legacy,
    });
    accountBadgeBreakdown = computeAccountBadgeBreakdown({
      chars,
      professionRows: profRows,
      statRows: stRows,
      achievementRows: achRows,
    });

    const charName = new Map(chars.map((c) => [c.id, c.name]));
    recent = achRows
      // Badges caught up on a first sync have no real date, so they are not "recent"
      .filter((a) => !!a.earned_at && !a.backfilled)
      .sort((a, b) => new Date(b.earned_at as string).getTime() - new Date(a.earned_at as string).getTime())
      .slice(0, 8)
      .map((a) => ({
        characterId: a.character_id,
        characterName: charName.get(a.character_id) ?? "Unknown",
        kind: a.kind,
        tier: a.tier,
        earnedAt: a.earned_at as string,
        label: labelFor(a.kind),
      }));

    // Showcase resolution (2026-10-03) - each pick fails soft to null if
    // whatever it points at (a character, a specific stat row, an earned
    // achievement, an equipped item) no longer exists, rather than showing
    // stale or broken data. profileRow's favorite_* columns are the raw
    // picks saved from the Edit Profile panel (see sql/profile-showcase.sql).
    const gRows = (gearRows ?? []) as EquippedGearRow[];

    if (profileRow?.favorite_character_id) {
      favoriteCharacter = chars.find((c) => c.id === profileRow.favorite_character_id) ?? null;
    }

    if (profileRow?.favorite_statistic_character_id && profileRow.favorite_statistic_category && profileRow.favorite_statistic_name) {
      const statRow = stRows.find(
        (s) =>
          s.character_id === profileRow.favorite_statistic_character_id &&
          s.category === profileRow.favorite_statistic_category &&
          s.name === profileRow.favorite_statistic_name
      );
      if (statRow) {
        favoriteStatistic = {
          characterId: statRow.character_id,
          characterName: charName.get(statRow.character_id) ?? "Unknown",
          category: statRow.category,
          name: statRow.name,
          value: statRow.value,
        };
      }
    }

    if (profileRow?.favorite_achievement_type === "account" && profileRow.favorite_achievement_kind) {
      favoriteAchievement = {
        type: "account",
        kind: profileRow.favorite_achievement_kind as AccountAchievementKind,
      };
    } else if (
      profileRow?.favorite_achievement_type === "character" &&
      profileRow.favorite_achievement_character_id &&
      profileRow.favorite_achievement_kind
    ) {
      const owner = perCharacterItems.find((p) => p.characterId === profileRow.favorite_achievement_character_id);
      const item = owner?.items.find((i) => i.key === profileRow.favorite_achievement_kind);
      if (owner && item) {
        favoriteAchievement = { type: "character", characterId: owner.characterId, item };
      }
    }

    if (profileRow?.favorite_item_character_id && profileRow.favorite_item_slot) {
      const entry = gRows.find(
        (g) => g.character_id === profileRow.favorite_item_character_id && g.slot === profileRow.favorite_item_slot
      );
      if (entry && entry.item_name) {
        favoriteItem = {
          characterId: entry.character_id,
          characterName: charName.get(entry.character_id) ?? "Unknown",
          entry,
        };
      }
    }
  }

  return {
    // A profile row missing AND zero characters means this userId doesn't
    // correspond to anyone real (or, for the public page, the page shouldn't
    // pretend it found someone) - the caller decides what to show for that.
    found: !!profileRow || chars.length > 0,
    userId,
    displayName: profileRow?.display_name ?? "Adventurer",
    memberSince: authCreatedAt,
    avatarIcon: profileRow?.avatar_icon ?? null,
    bannerStyle: profileRow?.banner_style ?? null,
    motto: profileRow?.motto ?? null,
    characters: chars,
    mergedItems,
    itemOwner,
    recent,
    accountBadges: ((accountAchievementRows ?? []) as { kind: AccountAchievementKind }[]).map((r) => r.kind),
    accountBadgeProgress,
    accountBadgeBreakdown,
    // Only count achievements that actually earn Legacy Points - matching
    // the same "don't include any that don't give legacy points" fix made
    // to AccountLegacyPage.tsx's own completed count (2026-09-30). Without
    // this, a completed class/profession achievement worth 0 points bumped
    // "completed" to 1 while points stayed at 0, which read as a bug.
    legacyEarned: legacy.filter((r) => r.completed && (r.ui_points ?? 0) > 0).length,
    legacyPoints: legacy.filter((r) => r.completed).reduce((sum, r) => sum + (r.ui_points ?? 0), 0),
    iconOverrides,
    favoriteCharacter,
    favoriteStatistic,
    favoriteAchievement,
    favoriteItem,
    mainCharacter,
    mainCharacterItems,
    lootByCharacter: await loadLootByCharacter(client, userId, chars),
  };
}

// Separate from the main characters query so an error here (the loot_stats
// column not added yet - sql/loot-stats.sql) leaves the rest of the page alone.
async function loadLootByCharacter(
  client: SupabaseClient,
  userId: string,
  chars: { id: string; name: string }[]
): Promise<{ id: string; name: string; stats: LootStats }[]> {
  const { data, error } = await client.from("characters").select("id, loot_stats").eq("user_id", userId);
  if (error || !data) return [];
  const byId = new Map((data as { id: string; loot_stats: unknown }[]).map((r) => [r.id, r.loot_stats]));
  const out: { id: string; name: string; stats: LootStats }[] = [];
  for (const c of chars) {
    const stats = normalizeLootStats(byId.get(c.id));
    if (stats) out.push({ id: c.id, name: c.name, stats });
  }
  return out;
}

export type ShowcasePickerData = {
  // Only earned character achievements, one list per character - the Edit
  // Profile panel's "favourite achievement" picker only makes sense to
  // offer things you've actually earned.
  earnedAchievementsByCharacter: Record<string, { kind: string; label: string; tier: AchievementTier | null }[]>;
  // Every raw stat per character, filled or not - unlike achievements,
  // picking a statistic you haven't maxed is completely reasonable ("I'm
  // proud of my Deaths: 412" is a valid favourite).
  statsByCharacter: Record<string, { category: string; name: string; value: string }[]>;
  // Only filled equipped-gear slots - nothing to showcase in an empty one.
  gearByCharacter: Record<string, { slot: string; item_name: string }[]>;
  // Every account badge, earned or not, so the picker can show locked ones
  // greyed out rather than silently omitting them (same "see what you're
  // working toward" idea as the badges grid itself).
  accountBadges: { kind: AccountAchievementKind; label: string; earned: boolean }[];
};

// Separate, deliberately-lighter fetch just for populating the Edit Profile
// panel's showcase pickers (2026-10-03) - only called when that panel
// actually opens, not on every account page load, and only needs
// earned/available OPTIONS to list, not the full merged/tiered rendering
// loadAccountViewData already does for display. Always uses the browser's
// own RLS-scoped client since only the signed-in owner ever sees this panel.
export async function loadShowcasePickerData(client: SupabaseClient, userId: string): Promise<ShowcasePickerData> {
  const { data: characterRows } = await client.from("characters").select("id").eq("user_id", userId);
  const characterIds = (characterRows ?? []).map((c) => c.id as string);

  const empty: ShowcasePickerData = {
    earnedAchievementsByCharacter: {},
    statsByCharacter: {},
    gearByCharacter: {},
    accountBadges: Object.entries(ACCOUNT_ACHIEVEMENT_BADGES).map(([kind, badge]) => ({
      kind: kind as AccountAchievementKind,
      label: badge.label,
      earned: false,
    })),
  };
  if (characterIds.length === 0) return empty;

  const [{ data: achievementRows }, { data: statRows }, { data: professionRows }, { data: gearRows }, { data: accountRows }] =
    await Promise.all([
      client
        .from("achievements")
        .select("character_id, kind, tier, earned_at, backfilled, tier_copper_at, tier_silver_at, tier_gold_at, tier_platinum_at")
        .in("character_id", characterIds),
      client.from("character_statistics").select("character_id, category, name, value").in("character_id", characterIds),
      client.from("character_professions").select("character_id, profession, skill, recipes").in("character_id", characterIds),
      client.from("equipped_gear").select("character_id, slot, item_name").in("character_id", characterIds),
      client.from("account_achievements").select("kind").eq("user_id", userId),
    ]);

  const achRows = (achievementRows ?? []) as AchievementRowDB[];
  const stRows = (statRows ?? []) as StatRow[];
  const profRows = (professionRows ?? []) as ProfessionRow[];
  const { data: characterLevels } = await client
    .from("characters")
    .select("id, level, time_played_hours, top_pvp_rank")
    .eq("user_id", userId);
  const levelById = new Map((characterLevels ?? []).map((c) => [c.id as string, c as { level: number; time_played_hours: number | null; top_pvp_rank: number | null }]));

  const achByChar = new Map<string, AchievementRowDB[]>();
  for (const a of achRows) {
    const list = achByChar.get(a.character_id) ?? [];
    list.push(a);
    achByChar.set(a.character_id, list);
  }
  const statsByCharChar = new Map<string, StatRow[]>();
  for (const s of stRows) {
    const list = statsByCharChar.get(s.character_id) ?? [];
    list.push(s);
    statsByCharChar.set(s.character_id, list);
  }
  const recipesByChar = new Map<string, number>();
  const cookingRecipesByChar = new Map<string, number>();
  const highestProfessionSkillByChar = new Map<string, number>();
  for (const p of profRows) {
    const count = Array.isArray(p.recipes) ? p.recipes.length : 0;
    recipesByChar.set(p.character_id, (recipesByChar.get(p.character_id) ?? 0) + count);
    if (p.profession?.toLowerCase() === "cooking") {
      cookingRecipesByChar.set(p.character_id, (cookingRecipesByChar.get(p.character_id) ?? 0) + count);
    }
    highestProfessionSkillByChar.set(p.character_id, Math.max(highestProfessionSkillByChar.get(p.character_id) ?? 0, p.skill ?? 0));
  }

  const earnedAchievementsByCharacter: ShowcasePickerData["earnedAchievementsByCharacter"] = {};
  for (const characterId of characterIds) {
    const level = levelById.get(characterId);
    const items = buildAchievementItems({
      achievementRows: achByChar.get(characterId) ?? [],
      statRows: statsByCharChar.get(characterId) ?? [],
      recipesCount: recipesByChar.get(characterId) ?? 0,
      cookingRecipesCount: cookingRecipesByChar.get(characterId) ?? 0,
      hoursPlayed: level?.time_played_hours ?? 0,
      level: level?.level ?? 1,
      highestProfessionSkill: highestProfessionSkillByChar.get(characterId) ?? 0,
      topPvpRank: level?.top_pvp_rank ?? null,
    });
    earnedAchievementsByCharacter[characterId] = items
      .filter((i) => i.earned)
      .map((i) => ({ kind: i.key, label: i.name, tier: i.tier }));
  }

  const statsByCharacter: ShowcasePickerData["statsByCharacter"] = {};
  for (const characterId of characterIds) {
    statsByCharacter[characterId] = (statsByCharChar.get(characterId) ?? []).map((s) => ({
      category: s.category,
      name: s.name,
      value: s.value,
    }));
  }

  const gearByCharacter: ShowcasePickerData["gearByCharacter"] = {};
  for (const row of (gearRows ?? []) as { character_id: string; slot: string; item_name: string | null }[]) {
    if (!row.item_name) continue;
    const list = gearByCharacter[row.character_id] ?? [];
    list.push({ slot: row.slot, item_name: row.item_name });
    gearByCharacter[row.character_id] = list;
  }

  const earnedAccountKinds = new Set(((accountRows ?? []) as { kind: AccountAchievementKind }[]).map((r) => r.kind));
  const accountBadges = Object.entries(ACCOUNT_ACHIEVEMENT_BADGES).map(([kind, badge]) => ({
    kind: kind as AccountAchievementKind,
    label: badge.label,
    earned: earnedAccountKinds.has(kind as AccountAchievementKind),
  }));

  return { earnedAchievementsByCharacter, statsByCharacter, gearByCharacter, accountBadges };
}