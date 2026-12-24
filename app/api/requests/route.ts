import { NextRequest, NextResponse } from "next/server";
import { isAction } from "../../../lib/craftRequestRules";
import { createRequest, listRequests, moveRequest, NotSetUp, Refused, removeRequest } from "../../../lib/craftRequests";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Crafting requests (lib/craftRequests.ts). All of it needs the visitor's
// Supabase session token (Authorization: Bearer <access token>).
//   GET                    the ones they're part of, or could take on
//   POST  { recipe, crafter, times, brings, tip, note, character }
//   PATCH { id, action }   accept, decline, ready, deliver, cancel
//   DELETE { id }          a cancelled or declined one, for good

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const say = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

async function answer(req: NextRequest, act: (user: string, body: Record<string, unknown>) => Promise<void>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? (await supabaseAdmin.auth.getUser(jwt)).data?.user?.id : null;
  if (!user) return say("Log in first.", 401);
  try {
    if (req.method !== "GET") {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return say("Invalid request.", 400);
      await act(user, body);
    }
    return NextResponse.json(await listRequests(user), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Refused) return say(e.message, 409);
    if (e instanceof NotSetUp) return say("Crafting requests aren't switched on yet.", 503);
    console.error("crafting requests:", e);
    return say("That didn't work. Try again in a minute.", 500);
  }
}

export const GET = (req: NextRequest) => answer(req, async () => {});
export const POST = (req: NextRequest) => answer(req, createRequest);
export const DELETE = (req: NextRequest) =>
  answer(req, async (user, b) => {
    if (typeof b.id !== "string" || !UUID.test(b.id)) throw new Refused("Invalid request.");
    await removeRequest(user, b.id);
  });
export const PATCH = (req: NextRequest) =>
  answer(req, async (user, b) => {
    if (typeof b.id !== "string" || !UUID.test(b.id) || !isAction(b.action)) throw new Refused("Invalid request.");
    await moveRequest(user, b.id, b.action);
  });
