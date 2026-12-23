import { NextRequest, NextResponse } from "next/server";
import { cleanLists } from "../../../lib/shoppingLists";
import { readSaved, saveLists } from "../../../lib/shoppingSaved";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// The signed-in visitor's own shopping lists. Needs their Supabase session
// token (Authorization: Bearer <access token>).
//   GET   { rev, lists }
//   PUT   saves { rev, lists }; 409 with the newer copy when rev is behind

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? (await supabaseAdmin.auth.getUser(jwt)).data?.user?.id : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    if (req.method !== "PUT") return reply(await readSaved(user));
    const body = (await req.json().catch(() => null)) as { rev?: unknown; lists?: unknown } | null;
    const lists = cleanLists(body?.lists);
    if (!lists || typeof body?.rev !== "number") return reply({ error: "Those lists aren't valid." }, 400);
    const r = await saveLists(user, body.rev, lists);
    return reply(r.saved, r.ok ? 200 : 409);
  } catch (e) {
    console.error("shopping lists:", e);
    return reply({ error: "Your lists couldn't be saved. Try again in a minute." }, 500);
  }
}

export const GET = handle;
export const PUT = handle;
