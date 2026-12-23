import { NextRequest, NextResponse } from "next/server";
import { cleanSettings } from "../../../lib/goldGoals";
import { goldLight, goldView, saveGold } from "../../../lib/goldWallet";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// The signed-in visitor's own gold goals. Needs their Supabase session token
// (Authorization: Bearer <access token>).
//   GET            everything the Gold Goals page shows
//   GET ?light=1   only the goals and the totals (dashboard, Deals)
//   PUT            saves { rev, floor, goals }, answers with the new page

export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function userOf(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
}

export async function GET(req: NextRequest) {
  const user = await userOf(req);
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    return reply(await (req.nextUrl.searchParams.get("light") ? goldLight(user) : goldView(user)));
  } catch (e) {
    console.error("gold goals:", e);
    return reply({ error: "Couldn't load your goals. Try again in a minute." }, 500);
  }
}

export async function PUT(req: NextRequest) {
  const user = await userOf(req);
  if (!user) return reply({ error: "Log in first." }, 401);
  const next = cleanSettings(await req.json().catch(() => null));
  if (!next) return reply({ error: "Something in that goal isn't valid." }, 400);
  try {
    if (!(await saveGold(user, next))) return reply({ error: "Your goals were changed in another tab. Refresh, then try again." }, 409);
    return reply(await goldView(user));
  } catch (e) {
    console.error("gold goals:", e);
    return reply({ error: "Couldn't save that. Try again in a minute." }, 500);
  }
}
