// Server-only. The cheapest way to get each raid consumable right now.

import { CONSUMABLES, type Consumable } from "./consumables";
import { costToBuy, craftLine, crafters, itemBasics, recipesMaking, type Market } from "./marketView";

export type Supply = Consumable & {
  item: ReturnType<typeof itemBasics>;
  buy: number | null; // each, buying five
  listed: boolean; // some for sale, but fewer than five
  craft: number | null; // materials for one
  makers: string[];
  recipe: number | null;
  yields: number; // made each time
};

export async function raidSupplies(m: Market): Promise<Supply[]> {
  const who = await crafters();
  return CONSUMABLES.map((c) => {
    const b = costToBuy(m, c.id, 5);
    const lines = recipesMaking(c.id).map((r) => craftLine(m, r, who)).filter((l) => l !== null);
    const best = lines.sort((x, y) => (x.cost ?? Infinity) - (y.cost ?? Infinity))[0];
    return {
      ...c,
      item: itemBasics(m, c.id),
      buy: b.got ? Math.round(b.cost / b.got) : null,
      listed: b.got > 0 && b.got < 5,
      craft: best?.cost != null ? Math.round(best.cost) : null,
      makers: [...new Set(lines.flatMap((l) => l.crafters.map((x) => x.character)))],
      recipe: best?.recipe.id ?? null,
      yields: best?.yieldAvg ?? 1,
    };
  });
}
