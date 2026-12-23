import type { Metadata } from "next";
import RaidPrep from "./RaidPrep";

export const metadata: Metadata = { title: "Raid Prep · WoW Forever Tracker" };

// Plan a raid, say who's coming, and see what's still missing (2026-12-24,
// from the site review)
export default function RaidsPage() {
  return (
    <main className="mx-auto max-w-[1100px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Raid Prep</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Plan a raid, say who&apos;s coming, and see what still needs sorting before you start.</p>
      <RaidPrep />
    </main>
  );
}
