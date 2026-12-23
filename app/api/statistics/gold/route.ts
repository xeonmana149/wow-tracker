import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

// The signed-in visitor's own gold statistics, by character. Needs their
// session token (Authorization: Bearer <access token>).

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? (await supabaseAdmin.auth.getUser(jwt)).data?.user?.id : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  const { data, error } = await supabaseAdmin
    .from("character_statistics")
    .select("character_id, category, name, value, characters!inner(user_id)")
    .eq("characters.user_id", user)
    .like("value", "%MoneyFrame%");
  if (error) {
    console.error("own gold statistics:", error.message);
    return reply({ error: "Couldn't load your gold statistics." }, 500);
  }
  const by: Record<string, { category: string; name: string; value: string }[]> = {};
  for (const r of data) (by[r.character_id] ??= []).push({ category: r.category, name: r.name, value: r.value });
  return reply(by);
}
