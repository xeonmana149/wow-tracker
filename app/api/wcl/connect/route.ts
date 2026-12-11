import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { authorizeUrl, disconnect } from "../../../../lib/wclUser";

// "Connect Warcraft Logs" (2026-12-11). POST: where to send the browser to
// sign in on Warcraft Logs. DELETE: disconnect. Both need the visitor's
// session (Authorization: Bearer <access token>). See lib/wclUser.ts.
async function caller(req: NextRequest): Promise<string | null> {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await supabaseAdmin.auth.getUser(jwt);
  return data?.user?.id ?? null;
}

export async function POST(req: NextRequest) {
  const userId = await caller(req);
  if (!userId) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  if (!process.env.WCL_CLIENT_ID || !process.env.WCL_CLIENT_SECRET) return NextResponse.json({ error: "Warcraft Logs isn't set up on the site." }, { status: 500 });
  return NextResponse.json({ url: authorizeUrl(req.nextUrl.origin, userId) });
}

export async function DELETE(req: NextRequest) {
  const userId = await caller(req);
  if (!userId) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  await disconnect(userId);
  return NextResponse.json({ ok: true });
}
