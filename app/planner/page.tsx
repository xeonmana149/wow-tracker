import type { Metadata } from "next";
import { logPlaces } from "../../lib/collectionLog";
import { plannerData } from "../../lib/goals";
import { listKind } from "../../lib/trackedLists";
import ListToggle from "../ListToggle";
import Planner, { type PlannerStart } from "./Planner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Group Planner · WoW Forever Tracker" };

// Pick who's on, how long you've got, and see which run helps the most of
// you (2026-12-23, from the site review)
export default async function PlannerPage({ searchParams }: { searchParams: Promise<PlannerStart> }) {
  const [start, data] = await Promise.all([
    searchParams,
    listKind().then(plannerData).catch((e) => {
      console.error("planner:", e);
      return null;
    }),
  ]);
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Group Planner</h1>
      <p className="mt-3 text-gray-400">Pick who&apos;s on and how long you&apos;ve got. The runs that help the most of you come first, and you can vote on where to go.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-400">Going by everyone&apos;s <ListToggle server={await listKind()} refresh /> list</div>
      {!data ? (
        <p className="mt-6 text-red-400">The planner couldn&apos;t load. Try again in a minute.</p>
      ) : data.people.length === 0 ? (
        <p className="mt-6 text-gray-400">The planner works from level 60 characters, and there aren&apos;t any yet.</p>
      ) : (
        <Planner data={data} start={start} places={logPlaces().map(({ name, raid }) => ({ name, raid }))} />
      )}
    </main>
  );
}
