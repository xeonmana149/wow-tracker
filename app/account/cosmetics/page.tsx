import type { Metadata } from "next";
import Cosmetics from "./Cosmetics";

export const metadata: Metadata = { title: "Cosmetics · WoW Forever Tracker" };

export default function CosmeticsPage() {
  return (
    <main className="mx-auto max-w-5xl p-4 md:p-6">
      <h1 className="text-3xl font-bold">Cosmetics</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Each character has its own title and frame, unlocked by what that character has done. Your account has a name colour and a frame for its own picture. The MVP of each week also gets a badge by their name for the week after.</p>
      <Cosmetics />
    </main>
  );
}
