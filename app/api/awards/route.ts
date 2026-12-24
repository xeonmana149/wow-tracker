import { NextRequest, NextResponse } from "next/server";
import { AWARD_KEYS, type AwardKey } from "../../../lib/awards";
import { awardView, voteAward } from "../../../lib/awardStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Votes on last week's awards. Needs the visitor's Supabase session token
// (Authorization: Bearer <access token>).
//   GET
//   PUT  { week, key, pick: player or post id | null } sets or takes back one
export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest, change?: (user: string) => Promise<string | null>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    const wrong = change ? await change(user) : null;
    return wrong ? reply({ error: wrong }, 409) : reply(await awardView(user));
  } catch (e) {
    console.error("awards:", e);
    return reply({ error: "That didn't work. Try again in a minute." }, 500);
  }
}

export const GET = (req: NextRequest) => handle(req);

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { week?: unknown; key?: unknown; pick?: unknown } | null;
  if (typeof b?.week !== "string" || !AWARD_KEYS.includes(b.key as AwardKey) || !(b.pick === null || (typeof b.pick === "string" && /^[0-9a-f-]{36}$/i.test(b.pick)))) return reply({ error: "That isn't a valid vote." }, 400);
  const { week, key, pick } = b as { week: string; key: AwardKey; pick: string | null };
  return handle(req, (user) => voteAward(user, week, key, pick));
}
