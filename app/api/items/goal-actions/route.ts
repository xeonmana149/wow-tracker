import { NextRequest, NextResponse } from "next/server";
import { goalActions } from "../../../../lib/goals";

// What to do about items a character still needs (lib/goals.ts):
// GET ?ids=1,2,3[&faction=Horde][&character=Xeon Mana]
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const ids = [...new Set((q.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 40);
  if (!ids.length) return NextResponse.json({ items: {} });
  try {
    const items = await goalActions(ids, q.get("faction"), q.get("character")?.slice(0, 60) ?? null);
    return NextResponse.json({ items }, { headers: { "cache-control": "public, max-age=120, s-maxage=300" } });
  } catch (e) {
    console.error("goal actions:", e);
    return NextResponse.json({ error: "Couldn't work out next steps" }, { status: 503 });
  }
}
