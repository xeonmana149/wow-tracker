import { NextRequest, NextResponse } from "next/server";
import { MAX_PICKS } from "../../../lib/runVotes";
import { vote, voteView } from "../../../lib/runVoteStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Tonight's vote in the Group Planner. Needs the visitor's Supabase session
// token (Authorization: Bearer <access token>).
//   GET   everyone's votes
//   PUT   { place, as: "want" | "help" | null } changes the visitor's own
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function userOf(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
}

export async function GET(req: NextRequest) {
  const user = await userOf(req);
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    return reply(await voteView(user));
  } catch (e) {
    console.error("votes:", e);
    return reply({ error: "Couldn't load the votes. Try again in a minute." }, 500);
  }
}

export async function PUT(req: NextRequest) {
  const user = await userOf(req);
  if (!user) return reply({ error: "Log in first." }, 401);
  const b = (await req.json().catch(() => null)) as { place?: unknown; as?: unknown } | null;
  if (typeof b?.place !== "string" || !(b.as === "want" || b.as === "help" || b.as === null)) return reply({ error: "That isn't a valid vote." }, 400);
  try {
    const r = await vote(user, b.place, b.as);
    if (r === "not-allowed") return reply({ error: "You need a level 60 character on the site to vote." }, 403);
    if (r === "no-place") return reply({ error: "That place isn't on the list." }, 400);
    if (r === "too-many") return reply({ error: `You can back up to ${MAX_PICKS} places a night. Take one back first.` }, 409);
    return reply(await voteView(user));
  } catch (e) {
    console.error("votes:", e);
    return reply({ error: "Couldn't save that. Try again in a minute." }, 500);
  }
}
