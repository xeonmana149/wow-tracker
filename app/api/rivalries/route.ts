import { NextRequest, NextResponse } from "next/server";
import { DAYS, KINDS, type RivalKind } from "../../../lib/rivalries";
import { challenge, drop, rivalView } from "../../../lib/rivalryStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Challenges between players (Competitions page). Needs the visitor's
// Supabase session token (Authorization: Bearer <access token>).
//   GET     every challenge, and what the visitor could stake
//   POST    { to, kind, what, days } sends one
//   DELETE  { id } takes back one they sent, or turns down one sent to them
export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest, change?: (user: string) => Promise<string | null>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    const wrong = change ? await change(user) : null;
    return wrong ? reply({ error: wrong }, 409) : reply(await rivalView(user));
  } catch (e) {
    console.error("rivalries:", e);
    return reply({ error: change ? "Couldn't save that. Try again in a minute." : "Couldn't load the challenges. Try again in a minute." }, 500);
  }
}

export const GET = (req: NextRequest) => handle(req);

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof b?.to !== "string" || typeof b.what !== "string" || !KINDS.includes(b.kind as RivalKind) || !DAYS.includes(b.days as (typeof DAYS)[number])) return reply({ error: "That isn't a valid challenge." }, 400);
  const { to, what, kind, days } = b as { to: string; what: string; kind: RivalKind; days: number };
  return handle(req, (user) => challenge(user, to, kind, what, days));
}

export async function DELETE(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof b?.id !== "string") return reply({ error: "That isn't a challenge." }, 400);
  const id = b.id;
  return handle(req, (user) => drop(user, id));
}
