import { NextRequest, NextResponse } from "next/server";
import { alertHits } from "../../../../lib/priceAlertStore";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

// The tracker app asks this after each auction update, with the account's
// sync token, and shows a Windows popup for each alert it hasn't shown yet.
//   { hits: [{ id, dir, price, title, body }] }, or hits: null when the
//   prices are too old to go by

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!token) return NextResponse.json({ error: "Missing token" }, { status: 400 });
  const { data } = await supabaseAdmin.from("user_sync_tokens").select("user_id").eq("token", token).maybeSingle();
  if (!data) return NextResponse.json({ error: "Unknown sync token" }, { status: 401 });
  try {
    return NextResponse.json({ v: 1, hits: await alertHits(data.user_id as string) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("price alert check:", e);
    return NextResponse.json({ error: "Couldn't check the alerts" }, { status: 500 });
  }
}
