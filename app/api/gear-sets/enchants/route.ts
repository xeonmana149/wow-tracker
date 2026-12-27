import { NextRequest, NextResponse } from "next/server";
import { advise, ENCHANTS, fits, kindOf, specKey } from "../../../../lib/enchants";
import { option } from "../../../../lib/enchantPlan";
import type { EnchantOption } from "../../../../lib/enchantTypes";
import { foreverGear } from "../../../../lib/foreverGear";
import { marketFor } from "../../../../lib/goals";
import { crafters } from "../../../../lib/marketView";

export const maxDuration = 60;

// Every enchant that can go on an item in a slot, the ones top raiders of the
// spec use first: GET ?slot=Hands&item=123[&faction=Horde][&cls=&spec=]
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const slot = p.get("slot") ?? "";
  const id = Number(p.get("item"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ enchants: [] });
  try {
    const [gear, market, who] = await Promise.all([foreverGear([id]), marketFor(p.get("faction")), crafters()]);
    const hand = gear.get(id)?.hand ?? "";
    // Weapon enchants don't go on a fishing pole
    const kind = /fishing pole/i.test(hand) ? "none" : kindOf(slot, [hand]);
    const key = specKey(p.get("cls") ?? "", p.get("spec"));
    const uses = (key && kind !== "none" && advise(key, slot, kind)?.uses) || new Map();
    const seen = new Set<number>();
    const enchants = ENCHANTS.filter((e) => !e.off && kind !== "none" && fits(e, slot, kind) && !seen.has(e.id) && seen.add(e.id)).map((e): EnchantOption => option(e, uses.get(e) ?? 0, market, who));
    enchants.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, undefined, { numeric: true }));
    return NextResponse.json({ enchants }, { headers: { "cache-control": "public, max-age=300, s-maxage=600" } });
  } catch (e) {
    console.error("slot enchants:", e);
    return NextResponse.json({ error: "Couldn't load enchants" }, { status: 503 });
  }
}
