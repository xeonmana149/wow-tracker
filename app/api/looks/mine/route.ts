import { NextRequest, NextResponse } from "next/server";
import { cleanLook } from "../../../../lib/looks";
import { myLooks, saveLook } from "../../../../lib/lookStore";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

export const maxDuration = 60;

// The visitor's own cosmetics and what they've unlocked. Needs their
// Supabase session token (Authorization: Bearer <access token>).
//   GET          the last answer; with ?fresh, checked again
//   PUT  { title, frame, color }, each a key or null
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest, change?: (user: string) => Promise<string | null>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    const wrong = change ? await change(user) : null;
    return wrong ? reply({ error: wrong }, 409) : reply(await myLooks(user, req.nextUrl.searchParams.has("fresh")));
  } catch (e) {
    console.error("my looks:", e);
    return reply({ error: "That didn't work. Try again in a minute." }, 500);
  }
}

export const GET = (req: NextRequest) => handle(req);

export async function PUT(req: NextRequest) {
  const look = cleanLook(await req.json().catch(() => null));
  if (!look) return reply({ error: "That isn't a valid choice." }, 400);
  return handle(req, (user) => saveLook(user, look));
}
