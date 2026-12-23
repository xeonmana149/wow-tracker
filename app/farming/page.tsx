import type { Metadata } from "next";
import Farming from "./Farming";

export const metadata: Metadata = { title: "Farming · WoW Forever Tracker" };

export default function FarmingPage() {
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Farming</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Your saved Forever Gold trips, and which places pay best. Only you can see your trips.</p>
      <Farming />
    </main>
  );
}
