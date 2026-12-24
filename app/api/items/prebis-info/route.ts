import { NextRequest, NextResponse } from "next/server";
import { foreverLevels } from "../../../../lib/foreverGear";
import { itemSourcesForever } from "../../../../lib/itemSources";
import { houseName, marketHouses, readSite } from "../../../../lib/marketCollector";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

// Everything the Pre-BiS card shows about its items (2026-12-08, "links to
// wowhead, source, drop chance ... ilvl, price on auction house if it's
// buyable"): GET ?ids=1,2,3[&faction=Horde]
//
// -> { house: "Horde auction house" | null, items: { [id]: {
//      quality, ilvl, req, binding, sources, more, place,
//      ah: { price, listed, sold } | null } } }
//
// ah.price is what one costs right now (market price, or the cheapest
// buyout); with nothing listed, ah.sold is what it last sold for.

export async function GET(req: NextRequest) {
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 120);
  if (!ids.length) return NextResponse.json({ house: null, items: {} });

  const faction = req.nextUrl.searchParams.get("faction") ?? "";
  const houses = marketHouses();
  const house = houses.find((h) => faction && houseName(h).toLowerCase().startsWith(faction.toLowerCase())) ?? houses[0] ?? null;

  const [{ data: rows }, site] = await Promise.all([
    supabaseAdmin.from("items").select("id, level, required_level, binding, quality_color").in("id", ids),
    house ? readSite(house).catch(() => null) : Promise.resolve(null),
  ]);
  const row = new Map((rows ?? []).map((r) => [r.id as number, r]));
  // Wowhead's tooltips, a few at a time (cached for a week)
  const sources = new Map<number, Awaited<ReturnType<typeof itemSourcesForever>>>();
  for (let i = 0; i < ids.length; i += 12)
    await Promise.all(ids.slice(i, i + 12).map(async (id) => sources.set(id, await itemSourcesForever(id))));

  // Items the table doesn't have yet: their level is on Wowhead's tooltip
  const levels = await foreverLevels(ids.filter((id) => !row.has(id)));

  const items: Record<number, unknown> = {};
  for (const id of ids) {
    const r = row.get(id);
    const src = sources.get(id)!;
    const s = site?.items[id];
    const [, , avgSold, min, listed] = s?.r ?? [0, -1, 0, 0, 0];
    items[id] = {
      quality: r?.quality_color ? `#${r.quality_color}` : null,
      ilvl: r?.level ?? levels.get(id) ?? null,
      req: r?.required_level ?? null,
      binding: r?.binding ?? null,
      sources: src.sources,
      more: src.more,
      place: src.place,
      ah: s && (listed > 0 || avgSold > 0) ? { price: listed > 0 ? s.mkt || min : 0, listed, sold: Math.round(avgSold) } : null,
    };
  }
  return NextResponse.json(
    { house: site && house ? houseName(house) : null, items },
    { headers: { "cache-control": "public, max-age=300, s-maxage=600" } }
  );
}
