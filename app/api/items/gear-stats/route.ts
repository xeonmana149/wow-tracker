import { NextRequest, NextResponse } from "next/server";
import { foreverGear } from "../../../../lib/foreverGear";

// Items' stats, effects and set bonuses as Forever has them now, for the
// Pre-BiS card's totals: GET ?ids=1,2,3 -> { items: { [id]: GearItem } }
// (an item with no answer is left out)
export async function GET(req: NextRequest) {
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 40);
  const got = await foreverGear(ids);
  // A missing item may only be Wowhead not answering: don't keep that long
  const keep = got.size === ids.length ? "public, max-age=3600, s-maxage=86400" : "no-store";
  return NextResponse.json({ items: Object.fromEntries(got) }, { headers: { "cache-control": keep } });
}
