import { NextRequest, NextResponse } from "next/server";
import { wowheadItemByName } from "../../../../lib/wowheadItem";

// /api/items/by-name?name=Seed of Eternity
// For item names in Activity posts the items table doesn't have yet
// (lib/activityItems.ts). Kept by Vercel's cache: a found item for a week,
// an unknown one for an hour.
export async function GET(req: NextRequest) {
  const name = (req.nextUrl.searchParams.get("name") ?? "").trim();
  if (!name || name.length > 80) return NextResponse.json({ error: "name needed" }, { status: 400 });
  try {
    const item = await wowheadItemByName(name);
    return NextResponse.json(
      { item },
      { headers: { "Cache-Control": `public, s-maxage=${item ? 7 * 86400 : 3600}` } }
    );
  } catch {
    return NextResponse.json({ error: "lookup failed" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
