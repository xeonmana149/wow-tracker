import { NextRequest, NextResponse } from "next/server";
import { plannerData } from "../../../lib/goals";
import { asKind } from "../../../lib/listCookie";

export const dynamic = "force-dynamic";

// Everything the dashboard's Tonight panel and the group planner choose from:
// GET ?list=prebis|bis, the gear list to go by
export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(await plannerData(asKind(req.nextUrl.searchParams.get("list"))));
  } catch (e) {
    console.error("planner:", e);
    return NextResponse.json({ error: "Couldn't load the planner" }, { status: 503 });
  }
}
