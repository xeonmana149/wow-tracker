import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import { cachedRuns } from "../../../lib/runCache";
import { RACE_FACTION } from "../../../lib/options";
import { pointsForLevel } from "../../../lib/talents";
import { LEGACY_CAP } from "../../../lib/legacy";
import { characterBars, whatsNext } from "../../../lib/progress";
import type { AchievementTier } from "../../../lib/achievements";
import OwnerActions from "./OwnerActions";
import CharacterRender from "./CharacterRender";
import ProfessionsCard from "./ProfessionsCard";
import GearCard from "./GearCard";
import RacialsCard from "./RacialsCard";
import StatsCard from "./StatsCard";
import { deriveStats, type GearRow, type TalentRow } from "../../../lib/derivedStats";
import ProgressBars from "../../ProgressBars";
import NextList from "../../NextList";
import ImportPanel from "./ImportPanel";
import { listsOf } from "../../../lib/trackedLists";
import GearLists from "./GearLists";
import { guideList, prebuiltSetsForClass } from "../../../lib/bis";
import NeedsSetupBanner from "./NeedsSetupBanner";
import WishlistCard from "./WishlistCard";
import { gearScores } from "../../../lib/gearScores";
import { CharacterCrest, CharacterTitle, GearScoreText } from "../../Look";
import CurrencyCard from "./CurrencyCard";
import { toPurse } from "../../../lib/currencies";
import { ownedOf } from "../../../lib/ownedGear";
import EnchantsCard from "./EnchantsCard";
import { EnchantProvider } from "./enchantData";
import NextUpgrades from "../../upgrades/NextUpgrades";
import PreBisCard from "./PreBisCard";
import { PREBIS_SELECT } from "../../../lib/gearTotals";
import StatisticsCard from "./StatisticsCard";
import { withoutGold, withoutGoldAmounts } from "../../../lib/goldStats";
import StatPeriods from "../../StatPeriods";
import PvpCard, { type PvpData } from "./PvpCard";
import { CharacterLootCard } from "../../LootCard";
import { normalizeLootStats } from "../../../lib/lootStats";
import AttunementsCard from "./AttunementsCard";
import DungeonsCard from "./DungeonsCard";
import RaidParseChip from "./RaidParseChip";
import RecentRunsCard from "./RecentRunsCard";
import { joinSplitRuns, type RunRow } from "../../../lib/runs";
import { characterTitle, shownTitle, titleParts } from "../../../lib/titles";
import { pvpRankName } from "../../../lib/pvpRank";
import ReputationsCard, { type ReputationRow } from "./ReputationsCard";
import AchievementShowcase from "../../AchievementShowcase";
import { buildAchievementItems, pickShowcaseItems } from "../../achievementBoard";
import {
  armoryExtraSlots,
  armoryUrl,
  getArmoryCharacter,
  getArmoryPvp,
  getArmoryReputations,
  renderBox,
  renderUrl,
  sinceText,
} from "../../../lib/armory";
import CharacterTabs from "./CharacterTabs";
import Loadouts from "./sets/Loadouts";


export const dynamic = "force-dynamic";

function sum(o: Record<string, number>) {
  return Object.values(o).reduce((a, b) => a + b, 0);
}

function treeText(o: Record<string, number>) {
  const parts = Object.entries(o).map(([tree, points]) => `${tree} ${points}`);
  return parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
}

export default async function CharacterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const { data: character } = await supabase
    .from("characters")
    .select("*, profiles!user_id(display_name, legacy_points)")
    .eq("id", id)
    .single();

  if (!character) {
    notFound();
  }

  // Everything the page shows, asked for side by side
  const [
    { data: professions },
    { data: gear },
    { data: stats },
    { data: talentRows },
    { data: legacyRows },
    { data: wishlist },
    { data: statisticRows },
    { data: reputationRows },
    { data: achievementRows },
    { data: prebisRows },
    runRows,
    armory,
    armoryReps,
    armoryPvp,
    prebisList,
    bisList,
  ] = await Promise.all([
    supabase.from("character_professions").select("id, profession, skill, recipes").eq("character_id", id),
    supabase
      .from("equipped_gear")
      .select("slot, item_name, item_link, item_id, item_quality, item_icon, tooltip, items(required_level, required_level_scanned)")
      .eq("character_id", id),
    supabase.from("character_stats").select("stat, value").eq("character_id", id),
    supabase.from("character_talents").select("slot, tree, talent, rank").eq("character_id", id),
    supabase.from("character_legacy").select("rank").eq("character_id", id),
    supabase
      .from("character_wishlist")
      .select("id, item_id, item_name, note, priority, obtained")
      .eq("character_id", id)
      .order("created_at", { ascending: true }),
    supabase.from("character_statistics").select("category, name, value").eq("character_id", id),
    supabase
      .from("character_reputations")
      .select("name, header, standing, standing_label, value, max")
      .eq("character_id", id)
      .order("name"),
    supabase.from("achievements").select("kind, tier, earned_at, backfilled").eq("character_id", id),
    supabase.from("character_prebis").select(PREBIS_SELECT).eq("character_id", id).order("created_at", { ascending: true }),
    // Dungeon and raid runs from the combat log, through lib/runCache (egress)
    cachedRuns((r) => r.character_id === id, 20),
    // Blizzard's Forever armory (lib/armory.ts); null when it doesn't know
    // the character, and the class crest shows instead of the picture
    getArmoryCharacter(character.name, character.ruleset),
    getArmoryReputations(character.name, character.ruleset),
    getArmoryPvp(character.name, character.ruleset),
    listsOf([id], "prebis").then((l) => l.get(id) ?? null, () => null),
    listsOf([id], "bis").then((l) => l.get(id) ?? null, () => null),
  ]);
  const legacySpent = (legacyRows ?? []).reduce((n, r) => n + r.rank, 0);

  // Supabase returns the joined `items` row as an object here (not an
  // array) since item_id -> items.id is a many-to-one relationship, but the
  // generated types don't always reflect that - cast defensively so
  // PreBisCard gets the shape it actually expects either way.
  const prebis = (prebisRows ?? []).map((r: any) => ({
    id: r.id,
    item_id: r.item_id,
    slot: r.slot,
    item: Array.isArray(r.items) ? r.items[0] ?? null : r.items ?? null,
  }));

  const faction = RACE_FACTION[character.race];

  const render = renderUrl(armory);
  // The title worn in game (addon, else armory) and the PvP rank's name
  const title = characterTitle(character.pvp, armory?.title) ?? shownTitle(character);
  const rankNumber = character.top_pvp_rank ?? armory?.pvp?.rank?.value ?? null;
  const rankName =
    typeof rankNumber === "number" && rankNumber > 0
      ? pvpRankName(rankNumber, character.faction, (character.pvp as { rankName?: string } | null)?.rankName)
      : null;
  const [box, scores] = await Promise.all([renderBox(render), gearScores([{ id: character.id, class: character.class, gear: gear ?? [] }])]);
  const gs = scores[character.id];
  // The full picture stands in the header, and in the gear card between the
  // slots, like the game's character window

  // Points spent in each tree, for each spec
  const perSlot: Record<number, Record<string, number>> = { 1: {}, 2: {} };
  for (const r of talentRows ?? []) {
    const s = r.slot === 2 ? 2 : 1;
    perSlot[s][r.tree] = (perSlot[s][r.tree] ?? 0) + r.rank;
  }
  const talentBudget = pointsForLevel(character.level);
  // Defense and hit from gear and talents (the game won't say)
  const derived = deriveStats({
    level: character.level,
    cls: character.class,
    race: character.race,
    gear: (gear ?? []) as GearRow[],
    talents: (talentRows ?? []) as TalentRow[],
    talentSlot: character.off_spec && character.active_spec === 2 ? 2 : 1,
  });
  const hasSecondary = !!character.off_spec;
  const activeIsSecondary = hasSecondary && character.active_spec === 2;

  // Progress bars and the to-do list, worked out from what's been entered.
  // equipped_gear is passed through as-is (the raw items(level) join and
  // all) - whatsNext's gear-gap check normalizes that shape itself now.
  const progressInput = {
    level: character.level,
    off_spec: character.off_spec,
    active_spec: character.active_spec,
    character_professions: professions ?? [],
    character_talents: talentRows ?? [],
    character_legacy: legacyRows ?? [],
    equipped_gear: gear ?? [],
  };
  const bars = characterBars(progressInput);
  const todos = whatsNext(progressInput, character.profiles?.legacy_points ?? 0);
  if ((stats ?? []).length === 0) {
    todos.push({ kind: "setup", text: "Enter the character's stats" });
  }

  // Same gear-upgrade todos as above, reshaped as a slot -> gap lookup so
  // GearCard can flag the exact tile on the paperdoll instead of the
  // suggestion only existing as a line of text in What's Next.
  const weakGearSlots: Record<string, { requiredLevel: number; characterLevel: number }> = {};
  for (const t of todos) {
    if (t.kind === "gear" && t.slot && typeof t.value === "number" && typeof t.max === "number") {
      weakGearSlots[t.slot] = { requiredLevel: t.value, characterLevel: t.max };
    }
  }

  // Everything the header's Achievements showcase needs - built the same
  // way the full /achievements page builds it (see app/achievementBoard.ts),
  // so the two can never disagree about what's earned or how close the
  // next tier is.
  const recipesCount = (professions ?? []).reduce(
    (n, p) => n + (Array.isArray(p.recipes) ? p.recipes.length : 0),
    0
  );
  const achievementItems = buildAchievementItems({
    achievementRows: (achievementRows ?? []) as {
      kind: string;
      tier: AchievementTier | null;
      earned_at: string | null;
      backfilled: boolean | null;
    }[],
    statRows: statisticRows ?? [],
    recipesCount,
    // characters.* is selected wholesale above (select("*", ...)), so
    // time_played_hours (2026-09-27) is already on this row.
    hoursPlayed: character.time_played_hours ?? 0,
  });
  const showcaseItems = pickShowcaseItems(achievementItems, {
    pinnedKinds: character.showcase_kinds ?? null,
  });
  const earnedAchievementCount = achievementItems.filter((i) => i.earned).length;
  const achievementPoints = achievementItems.reduce((sum, i) => sum + i.points, 0);

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <NeedsSetupBanner
        characterId={character.id}
        ownerId={character.user_id}
        needsSetup={character.needs_setup}
        currentMainSpec={character.main_spec}
        currentRuleset={character.ruleset}
        currentCharacterType={character.character_type}
        characterClass={character.class}
      />

      <Link href="/" className="text-blue-400">← Back</Link>

      <header className="char-hero mt-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 md:gap-x-6">
          {render ? (
            <CharacterRender href={render} box={box} name={character.name} align="xMidYMax" className="hero-figure" />
          ) : (
          <CharacterCrest id={character.id}>
          <div className="crest">
            <span className="crest-fallback">{character.class.charAt(0)}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={armory ? `/api/avatar/${character.id}` : `/talent-icons/class_${character.class.toLowerCase()}.jpg`} alt="" />
          </div>
          </CharacterCrest>
          )}

          <div className="min-w-0 flex-1 lg:min-w-[20rem]">
            {/* The title on its own small line above the name, like a
                nameplate (2026-12-04: beside the name it looked off) */}
            {titleParts(title) ? (
              <p className="mb-0.5 text-xs font-semibold uppercase tracking-[0.3em] text-violet-300/90">
                {[titleParts(title)!.before, titleParts(title)!.after.replace(/^,\s*/, "")].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            <CharacterTitle id={character.id} />
            <h1 className="text-2xl font-bold sm:text-3xl md:text-4xl">{character.name}</h1>
            <p className="mt-1 font-semibold md:mt-2 md:text-lg">
              Level {character.level} {character.race} {character.class}
            </p>

            <div className="mt-2 flex flex-wrap gap-1.5 md:mt-3 md:gap-2">
              {faction && (
                <span className={`chip ${faction === "Alliance" ? "chip-alliance" : "chip-horde"}`}>
                  {faction}
                </span>
              )}
              {character.ruleset && <span className="chip">{character.ruleset}</span>}
              <span className="chip">{character.character_type}</span>
              {character.guild && <span className="chip">{`<${character.guild}>`}</span>}
              <Link href={`/account/${character.user_id}`} className="chip hover:underline">
                Owned by {character.profiles?.display_name ?? "Unknown"}
              </Link>
            </div>

            <div className="mt-1.5 flex flex-wrap gap-1.5 md:mt-2 md:gap-2">
              {gs && <span className="chip"><GearScoreText id={character.id} gear={gs} /> · item level {gs.level}</span>}
              <span className="chip">
                Main · {character.main_spec || "No spec"} ({character.main_role})
              </span>
              {hasSecondary && !activeIsSecondary && (
                <span className="chip chip-active">Active</span>
              )}
              {hasSecondary && (
                <span className="chip">
                  Off · {character.off_spec}
                  {character.off_role ? ` (${character.off_role})` : ""}
                </span>
              )}
              {activeIsSecondary && <span className="chip chip-active">Active</span>}
              {/* Raiders only; loads after the page (Warcraft Logs) */}
              {character.level >= 58 && (
                <Suspense fallback={null}>
                  <RaidParseChip id={character.id} name={character.name} ruleset={character.ruleset ?? null} role={character.main_role ?? null} />
                </Suspense>
              )}
            </div>

            {armory && (
              <p className="mt-2 hidden text-xs opacity-75 sm:block">
                Pictures from the{" "}
                <a href={armoryUrl(character.name)} target="_blank" rel="noreferrer" className="underline">
                  Forever armory
                </a>
                {sinceText(armory.lastUpdatedTimestamp?.iso8601) ? `, updated ${sinceText(armory.lastUpdatedTimestamp?.iso8601)}` : ""}
              </p>
            )}
          </div>

          <div className="hero-actions hero-links">
            <Link
              href={`/character/${character.id}/talents`}
              className="rounded bg-blue-600 px-4 py-2 text-white"
            >
              Talent planner
            </Link>
            <Link href={`/collections?who=${character.id}`} className="rounded bg-blue-600 px-4 py-2 text-white">
              Collection log
            </Link>
            {armory && (
              <Link
                href={`/character/${character.id}/collections`}
                className="rounded bg-blue-600 px-4 py-2 text-white"
              >
                Mounts &amp; pets
              </Link>
            )}
            <OwnerActions characterId={character.id} ownerId={character.user_id} />
          </div>
        </div>

        <AchievementShowcase
          characterId={character.id}
          ownerId={character.user_id}
          items={withoutGoldAmounts(showcaseItems)}
          earnedCount={earnedAchievementCount}
          totalCount={achievementItems.length}
          totalPoints={achievementPoints}
        />
      </header>

      {/* Progress and What's next (2026-12-03, "make these smaller or
          collapsible"): the bars on one line, and the to-do list folded
          away under a summary that opens it. On phones the bars are in there too. */}
      <section className="mt-4 rounded bg-neutral-800 px-4 py-3 md:p-4">
        <div className="hidden items-center gap-6 md:flex">
          <h2 className="shrink-0 font-bold">Progress</h2>
          <div className="min-w-0 flex-1">
            <ProgressBars bars={bars} wide />
          </div>
        </div>
        <details className="group md:mt-3 md:border-t md:border-neutral-700 md:pt-2">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm">
            <span className="inline-block text-gray-500 transition-transform group-open:rotate-90">▶</span>
            <span className="font-bold">What&apos;s next</span>
            <span className="min-w-0 truncate text-gray-400">
              {todos.length === 0 ? "All caught up" : `${todos.length} to do · ${todos[0].text}`}
            </span>
          </summary>
          <div className="mt-3 md:hidden">
            <ProgressBars bars={bars} />
          </div>
          <div className="mt-2">
            <NextList todos={todos} limit={10} empty="All caught up." dense />
          </div>
        </details>
      </section>

      {/* 2026-12-08 ("lay this page out better"): wide rows instead of three
          narrow columns, which squeezed the stats, professions and loot
          tables and ended at very different heights. The character sheet
          (gear beside stats) comes first, then runs, then the planners. */}
      <EnchantProvider characterId={character.id} on={character.level >= 60}>
      <CharacterTabs
        tabs={[
          { key: "gear", label: "Gear & stats", content: (
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <GearCard
            key={character.id}
            items={[...(gear ?? []), ...armoryExtraSlots(armory)]}
            characterName={character.name}
            title={title}
            rankName={rankName}
            rankNumber={rankNumber}
            race={character.race}
            charClass={character.class}
            level={character.level}
            characterId={character.id}
            ownerId={character.user_id}
            weakSlots={weakGearSlots}
            render={render}
            renderBox={box}
            renderBackground={armory?.render?.background?.url ?? null}
          />
          <StatsCard
            key={`stats-${character.id}`}
            characterId={character.id}
            ownerId={character.user_id}
            stats={stats ?? []}
            derived={derived}
            cls={character.class}
            race={character.race}
            level={character.level}
          />
      </div>
          ) },
          { key: "goals", label: "Gear sets, BiS & wishlist", content: (
      <Loadouts characterId={character.id} spec={character.main_spec} lists={{ prebis: prebisList, bis: bisList }}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
          {character.level >= 60 && <NextUpgrades characterId={character.id} characterName={character.name} ownerId={character.user_id} />}
          <GearLists
            enchants={<EnchantsCard brief characterName={character.name} />}
            characterId={character.id}
            characterName={character.name}
            ownerId={character.user_id}
            faction={character.faction ?? faction ?? null}
            purse={toPurse((character.pvp as { purse?: unknown } | null)?.purse)}
            owned={ownedOf(character.pvp)}
            worn={(gear ?? []).map((g) => ({ slot: g.slot, item_id: g.item_id, name: g.item_name, color: g.item_quality ? `#${g.item_quality.replace("#", "")}` : null }))}
            lists={{ prebis: prebisList, bis: bisList }}
          >
          <PreBisCard
            owned={ownedOf(character.pvp)}
            kind={bisList?.editable ? "bis" : "prebis"}
            characterId={character.id}
            ownerId={character.user_id}
            items={prebis}
            sets={prebuiltSetsForClass(character.class)}
            characterName={character.name}
            suggestedSetId={guideList(character.class, character.main_spec, perSlot[1], bisList?.editable ? "bis" : "prebis")?.id ?? null}
            equipped={(gear ?? []).map((g) => ({ slot: g.slot, item_id: g.item_id }))}
            faction={character.faction ?? faction ?? null}
            purse={toPurse((character.pvp as { purse?: unknown } | null)?.purse)}
          />
          </GearLists>
          </div>
          <div className="min-w-0 space-y-4">
          <CurrencyCard name={character.name} raw={(character.pvp as { purse?: unknown } | null)?.purse} />
          <WishlistCard
            characterId={character.id}
            ownerId={character.user_id}
            items={wishlist ?? []}
            owned={ownedOf(character.pvp)}
            equipped={(gear ?? []).map((g) => g.item_id)}
          />
          </div>
      </div>
      </Loadouts>
          ) },
          { key: "runs", label: "Runs & loot", content: (
            <>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <RecentRunsCard characterId={character.id} name={character.name} cls={character.class} runs={joinSplitRuns((runRows ?? []) as RunRow[]).slice(0, 10)} />
          <div className="space-y-4">
            <AttunementsCard name={character.name} faction={character.faction ?? faction ?? null} raw={(character.pvp as { attune?: unknown } | null)?.attune} />
            <DungeonsCard stats={withoutGold(statisticRows ?? [])} />
          </div>
      </div>
      <div className="mt-4">
          <CharacterLootCard stats={normalizeLootStats(character.loot_stats)} />
      </div>
            </>
          ) },
          { key: "builds", label: "Talents & professions", content: (
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="flex flex-col gap-4">
            <section className="rounded bg-neutral-800 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Talents</h2>
                <Link
                  href={`/character/${character.id}/talents`}
                  className="rounded bg-blue-600 px-3 py-1 text-sm text-white"
                >
                  Open planner
                </Link>
              </div>
              <p className="mt-2 text-sm text-gray-400">
                {hasSecondary ? `Primary (${character.main_spec || "not set"}): ` : ""}
                {sum(perSlot[1])} of {talentBudget} points spent
                {treeText(perSlot[1])}
              </p>
              {hasSecondary && (
                <p className="mt-1 text-sm text-gray-400">
                  Secondary ({character.off_spec}): {sum(perSlot[2])} of {talentBudget} points spent
                  {treeText(perSlot[2])}
                </p>
              )}
              {hasSecondary && (
                <p className="mt-2 text-xs text-gray-500">
                  The stats belong to the {activeIsSecondary ? "secondary" : "primary"} spec.
                </p>
              )}
            </section>
            <section className="rounded bg-neutral-800 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Legacy</h2>
                <Link
                  href={`/character/${character.id}/legacy`}
                  className="rounded bg-blue-600 px-3 py-1 text-sm text-white"
                >
                  Open planner
                </Link>
              </div>
              <p className="mt-2 text-sm text-gray-400">
                {legacySpent} of {LEGACY_CAP} points spent
              </p>
            </section>
        </div>
          <RacialsCard race={character.race} />
          <ProfessionsCard
            characterId={character.id}
            ownerId={character.user_id}
            professions={professions ?? []}
          />
      </div>
          ) },
          { key: "pvp", label: "PvP & reputation", content: (
            <>
      <div className="mt-4">
          <PvpCard
            honor={character.honor_points ?? null}
            rank={character.top_pvp_rank ?? null}
            faction={character.faction ?? null}
            pvp={(character.pvp ?? null) as PvpData}
            stats={withoutGold(statisticRows ?? [])}
            armory={armoryPvp}
          />
      </div>

      <div className="mt-4">
          <ReputationsCard reputations={(reputationRows ?? []) as ReputationRow[]} armory={armoryReps} />
      </div>
            </>
          ) },
          { key: "statistics", label: "Statistics", content: (
            <>
      <div className="mt-4 empty:hidden">
          <ImportPanel
          characterId={character.id}
          ownerId={character.user_id}
          professions={professions ?? []}
          activeSpec={character.active_spec ?? 1}
          />
      </div>

      <div className="mt-4 space-y-4">
        {character.user_id && !character.hidden && <StatPeriods userId={character.user_id} characterId={character.id} />}
        <StatisticsCard characterId={character.id} stats={withoutGold(statisticRows ?? [])} />
      </div>
            </>
          ) },
        ]}
      />
      </EnchantProvider>
    </main>
  );
}