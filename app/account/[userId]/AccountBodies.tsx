import Link from "next/link";
import type { AccountViewData } from "../../../lib/accountView";
import type { AccountStatisticsData } from "../../../lib/accountStatistics";
import AccountBadgesGrid from "../../AccountBadgesGrid";
import StatPeriods from "../../StatPeriods";
import AccountAchievementsTabs from "./achievements/AccountAchievementsTabs";
import StatisticsTabs from "./statistics/StatisticsTabs";

// The Achievements and Statistics pages without their data loading, so a
// private account's owner can be shown the same thing (see PrivateAccount).

function Header({ userId, title, text }: { userId: string; title: string; text: string }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-gray-400">{text}</p>
      </div>
      <Link href={`/account/${userId}`} className="text-xs text-amber-400 hover:underline">
        ← Back to Account
      </Link>
    </div>
  );
}

export function AchievementsBody({ userId, name, data }: { userId: string; name: string; data: AccountViewData }) {
  return (
    <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
      <Header userId={userId} title={`${name}'s Achievements`} text="Account-wide achievements, plus each character's own trophy cabinet." />

      <div className="mt-6 rounded-md border border-neutral-700 bg-neutral-800 p-4">
        <h2 className="text-lg">Account Achievements</h2>
        <AccountBadgesGrid
          accountBadges={data.accountBadges}
          accountBadgeProgress={data.accountBadgeProgress}
          accountBadgeBreakdown={data.accountBadgeBreakdown}
          iconOverrides={data.iconOverrides}
        />
      </div>

      {data.characters.length === 0 ? (
        <p className="mt-6 text-sm text-gray-500">No characters synced yet.</p>
      ) : (
        <div className="mt-6">
          <h2 className="text-lg">Character Achievements</h2>
          <AccountAchievementsTabs characters={data.characters} mainCharacterId={data.mainCharacter?.id ?? null} />
        </div>
      )}
    </main>
  );
}

export function StatisticsBody({ userId, name, data }: { userId: string; name: string; data: AccountStatisticsData }) {
  return (
    <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
      <Header userId={userId} title={`${name}'s Statistics`} text="Account-wide totals, plus each character's own statistics." />

      {data.characters.length === 0 ? (
        <p className="mt-6 text-sm text-gray-500">No characters synced yet.</p>
      ) : (
        <>
          <div className="mt-4"><StatPeriods userId={userId} characters={data.characters} /></div>
          <StatisticsTabs characters={data.characters} statsByCharacter={data.statsByCharacter} aggregated={data.aggregated} />
        </>
      )}
    </main>
  );
}
