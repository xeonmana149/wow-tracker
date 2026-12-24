import type { Metadata } from "next";
import Cosmetics from "./Cosmetics";

export const metadata: Metadata = { title: "Cosmetics · WoW Forever Tracker" };

export default function CosmeticsPage() {
  return (
    <main className="mx-auto max-w-5xl p-4 md:p-6">
      <h1 className="text-3xl font-bold">Cosmetics</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Pick a title, a frame and a name colour. Everyone sees them on your name and your characters&apos; pictures. You unlock more by playing.</p>
      <Cosmetics />
    </main>
  );
}
