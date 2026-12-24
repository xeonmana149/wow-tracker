import { NextRequest, NextResponse } from "next/server";
import { asKind } from "../../../lib/listCookie";
import { enchantView } from "../../../lib/enchantPlan";

// A character's enchants, the best ones for the spec and what they cost:
// GET ?character=<id>[&spec=Retribution][&list=bis]
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const id = q.get("character") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Which character?" }, { status: 400 });
  try {
    const view = await enchantView(id, q.get("spec"), asKind(q.get("list")));
    if (!view) return NextResponse.json({ error: "No such character" }, { status: 404 });
    return NextResponse.json(view, { headers: { "cache-control": "public, max-age=60, s-maxage=120" } });
  } catch (e) {
    console.error("enchants:", e);
    return NextResponse.json({ error: "Couldn't load enchants" }, { status: 503 });
  }
}
