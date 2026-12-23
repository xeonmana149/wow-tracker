import { NextRequest, NextResponse } from "next/server";
import { myAuctions } from "../../../../lib/myAuctions";
import { readUser, totalGoldSeries } from "../../../../lib/marketUser";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

// The signed-in visitor's own Forever Gold data, checked against the latest
// auction snapshot: which of their auctions have been undercut, their gold
// over time. Needs the visitor's Supabase session
// token (Authorization: Bearer <access token>).

export async function GET(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(jwt);
  const userId = auth?.user?.id;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const f = await readUser(userId);
  if (!f) return NextResponse.json({ empty: true }, { headers: { "Cache-Control": "no-store" } });

  const auctions = await myAuctions(f);
  const chars = Object.values(f.chars)
    .map((c) => ({ name: c.name, faction: c.faction, level: c.level, class: c.class, money: c.money, seen: c.seen }))
    .sort((a, b) => b.money - a.money);

  return NextResponse.json(
    {
      updated: f.updated,
      chars,
      auctions,
      gold: totalGoldSeries(f),
      // Each character's own series, for the chart's per-character views.
      goldByChar: Object.fromEntries(chars.map((c) => [c.name, f.gold[c.name] ?? []])),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
