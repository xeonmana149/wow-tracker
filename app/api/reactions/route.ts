import { NextRequest, NextResponse } from "next/server";
import { EMOJI, type Emoji } from "../../../lib/reactions";
import { react, socialView } from "../../../lib/reactionStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Reactions to activity posts, and challenges waiting on the visitor. Needs
// their Supabase session token (Authorization: Bearer <access token>).
//   GET
//   PUT  { post, e: emoji | null } sets or takes back the visitor's own
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest, change?: (user: string) => Promise<string | null>) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    const wrong = change ? await change(user) : null;
    return wrong ? reply({ error: wrong }, 409) : reply(await socialView(user));
  } catch (e) {
    console.error("reactions:", e);
    return reply({ error: "That didn't work. Try again in a minute." }, 500);
  }
}

export const GET = (req: NextRequest) => handle(req);

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { post?: unknown; e?: unknown } | null;
  if (typeof b?.post !== "string" || !/^[0-9a-f-]{36}$/i.test(b.post) || !(b.e === null || EMOJI.includes(b.e as Emoji))) return reply({ error: "That isn't a valid reaction." }, 400);
  const { post, e } = b as { post: string; e: Emoji | null };
  return handle(req, (user) => react(user, post, e));
}
