import { NextRequest, NextResponse } from "next/server";
import { cleanChange } from "../../../lib/farming";
import { changeFarm, farmOpen, farmView } from "../../../lib/farmStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// The signed-in visitor's own farming trips. Needs their Supabase session
// token (Authorization: Bearer <access token>).
//   GET            everything the Farming page shows
//   GET ?open=1    only sessions they haven't saved in game (dashboard)
//   POST           one change (lib/farming FarmChange), answers with the page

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
    return reply(req.nextUrl.searchParams.get("open") ? { open: await farmOpen(user) } : await farmView(user));
  } catch (e) {
    console.error("farming:", e);
    return reply({ error: "Couldn't load your farming trips. Try again in a minute." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const user = await userOf(req);
  if (!user) return reply({ error: "Log in first." }, 401);
  const change = cleanChange(await req.json().catch(() => null));
  if (!change) return reply({ error: "That change isn't valid." }, 400);
  try {
    if (!(await changeFarm(user, change))) return reply({ error: "That trip isn't here any more. Refresh the page." }, 404);
    return reply(await farmView(user));
  } catch (e) {
    console.error("farming:", e);
    return reply({ error: "Couldn't save that. Try again in a minute." }, 500);
  }
}
