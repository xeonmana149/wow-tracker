import { NextRequest, NextResponse } from "next/server";
import { PERIODS } from "../../../lib/statPeriodTypes";
import { statPeriod } from "../../../lib/statPeriods";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// What an account's statistics gained over a period.
//   GET ?user=<id>&period=session|7|30[&character=<id>]
// Works signed out, without gold. With the player's own session token
// (Authorization: Bearer) gold is included.

export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const user = q.get("user") ?? "";
  const character = q.get("character");
  const period = PERIODS.find((p) => p.key === q.get("period"))?.key;
  if (!UUID.test(user) || !period || (character && !UUID.test(character))) return reply({ error: "Bad request." }, 400);
  try {
    const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const viewer = jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
    const view = await statPeriod(user, character, period, viewer);
    return view ? reply(view) : reply({ error: "Not found." }, 404);
  } catch (e) {
    console.error("statistics period:", e);
    return reply({ error: "Couldn't load these statistics. Try again in a minute." }, 500);
  }
}
