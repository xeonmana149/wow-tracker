import { NextResponse } from "next/server";
import { plannerData } from "../../../lib/goals";

export const dynamic = "force-dynamic";

// Everything the dashboard's Tonight panel and the group planner choose from
export async function GET() {
  try {
    return NextResponse.json(await plannerData());
  } catch (e) {
    console.error("planner:", e);
    return NextResponse.json({ error: "Couldn't load the planner" }, { status: 503 });
  }
}
