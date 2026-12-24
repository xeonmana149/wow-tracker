import { NextRequest, NextResponse } from "next/server";
import { asKind, LIST_COOKIE } from "../../../lib/listCookie";
import { MAX_PLANS } from "../../../lib/raidPrep";
import { addRaid, answerRaid, dropRaid, moveRaid, prepView, type Fail } from "../../../lib/raidPrepStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Raid Prep. Needs the visitor's Supabase session token
// (Authorization: Bearer <access token>). Every call answers with the lot.
//   GET     ?brief=1 leaves out the gear and run checks
//   POST    { place, at, note } plans a raid
//   PATCH   { id, answer } the visitor's own answer, or { id, at } moves their raid
//   DELETE  { id } calls off their raid
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const FAIL: Record<Fail, [string, number]> = {
  "not-allowed": ["You need a level 60 character on the site to plan raids.", 403],
  "no-place": ["That raid isn't on the list.", 400],
  "bad-time": ["Pick a time from now to three months away.", 400],
  "too-many": [`You can have up to ${MAX_PLANS} raids planned. Call one off first.`, 409],
  gone: ["That raid isn't there any more, or isn't yours to change.", 404],
  bad: ["That answer doesn't work for that character.", 400],
};

async function handle(req: NextRequest, change?: (user: string, b: Record<string, unknown>) => Promise<"ok" | Fail>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? (await supabaseAdmin.auth.getUser(jwt)).data?.user?.id : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    if (change) {
      const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!b || typeof b !== "object") return reply({ error: "That isn't valid." }, 400);
      const r = await change(user, b);
      if (r !== "ok") return reply({ error: FAIL[r][0] }, FAIL[r][1]);
    }
    return reply(await prepView(user, req.nextUrl.searchParams.get("brief") === "1", asKind(req.cookies.get(LIST_COOKIE)?.value)));
  } catch (e) {
    console.error("raids:", e);
    return reply({ error: change ? "Couldn't save that. Try again in a minute." : "Couldn't load the raids. Try again in a minute." }, 500);
  }
}

export const GET = (req: NextRequest) => handle(req);
export const POST = (req: NextRequest) => handle(req, addRaid);
export const PATCH = (req: NextRequest) => handle(req, (user, b) => ("answer" in b ? answerRaid(user, b.id, b.answer) : moveRaid(user, b.id, b.at)));
export const DELETE = (req: NextRequest) => handle(req, (user, b) => dropRaid(user, b.id));
