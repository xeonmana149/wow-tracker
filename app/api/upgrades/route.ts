import { NextRequest, NextResponse } from "next/server";
import { upgradeView } from "../../../lib/upgrades";

export const maxDuration = 60;

// A character's upgrades, ranked: GET ?character=<id>
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("character") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Which character?" }, { status: 400 });
  try {
    const view = await upgradeView(id);
    if (!view) return NextResponse.json({ error: "No such character" }, { status: 404 });
    return NextResponse.json(view, { headers: { "cache-control": "public, max-age=60, s-maxage=120" } });
  } catch (e) {
    console.error("upgrades:", e);
    return NextResponse.json({ error: "Couldn't rank upgrades" }, { status: 503 });
  }
}
