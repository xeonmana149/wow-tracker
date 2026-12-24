import { NextRequest, NextResponse } from "next/server";
import { allLooks } from "../../../lib/lookStore";

// Everyone's title, frame and name colour. Pages ask on every visit, so it's
// shared for a few minutes; ?v= is for someone who just changed theirs.
export async function GET(req: NextRequest) {
  const own = req.nextUrl.searchParams.has("v");
  try {
    return NextResponse.json(await allLooks(own), { headers: { "Cache-Control": own ? "private, max-age=60" : "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    console.error("looks:", e);
    return NextResponse.json({ looks: {}, chars: {} }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
