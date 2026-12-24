import Link from "next/link";
import { encyclopedia } from "../../lib/encyclopedia";
import { CATEGORIES, EncHeader, Note, SOURCES_NOTE } from "./ui";

// The Forever Encyclopedia, moved here from Forever UI (lib/encyclopedia.ts)
export const metadata = { title: "Encyclopedia" };

export default function EncyclopediaHome() {
  const E = encyclopedia();
  const counts: Record<string, string> = {
    "/encyclopedia/items": `${E.items.size.toLocaleString()} items and where they come from`,
    "/encyclopedia/npcs": `${E.npcs.size.toLocaleString()} NPCs: vendors, trainers, quest givers, bosses`,
    "/encyclopedia/quests": `${E.quests.size.toLocaleString()} quests with givers, rewards and chains`,
    "/encyclopedia/dungeons": `${E.dungeons.size} dungeons and raids with boss loot`,
    "/encyclopedia/armory": `${E.sets.size} gear sets and their bonuses`,
    "/encyclopedia/professions": `${E.recipes.size.toLocaleString()} recipes, reagents and Merchant's Favor`,
    "/encyclopedia/reputations": `${E.factions.size} factions and their rewards`,
    "/encyclopedia/currencies": "What Reals and Marks buy, and who has how many",
    "/encyclopedia/pets": `${E.families.size} hunter pet families, ${E.abilities.size} abilities`,
    "/encyclopedia/books": `${E.books.length} Library Books and their rewards`,
    "/encyclopedia/trainers": "Class spells by level, weapon, pet and profession trainers",
  };
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Forever Encyclopedia" sub="Everything the in-game encyclopedia had, now on the site." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CATEGORIES.map((c) => (
          <Link key={c.href} href={c.href} className="rounded bg-neutral-800 p-4 hover:bg-neutral-700">
            <div className="font-bold">{c.label}</div>
            <div className="mt-1 text-xs text-gray-400">{counts[c.href]}</div>
          </Link>
        ))}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
