import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { reportCode, reportInfo } from "../../../../lib/wclRaids";

// Links a Warcraft Logs account to the caller's profile (2026-12-11), so
// reports it uploads are checked for our raid kills. Given a link to any
// report the account uploaded (the account is read from it), or a user
// page link with its number.
//
// POST { url } (url "" unlinks). Authorization: Bearer <access token>.
export async function POST(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(jwt);
  const userId = auth?.user?.id;
  if (!userId) return NextResponse.json({ error: "Log in first." }, { status: 401 });

  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const url = typeof body.url === "string" ? body.url.trim() : "";
  let account: { id: number; name: string } | null = null;
  if (url) {
    const code = reportCode(url);
    const userPage = url.match(/\/user\/(?:[a-z-]+\/)?(\d+)/i);
    try {
      if (code) {
        const info = await reportInfo(code);
        account = info?.owner ?? null;
        if (!account) return NextResponse.json({ error: "Couldn't find who uploaded that report." }, { status: 404 });
      } else if (userPage) {
        account = { id: Number(userPage[1]), name: `user ${userPage[1]}` };
      } else {
        return NextResponse.json({ error: "Paste a link to a report you uploaded to Warcraft Logs." }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Couldn't reach Warcraft Logs. Try again in a bit." }, { status: 502 });
    }
  }
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ wcl_user_id: account?.id ?? null, wcl_user_name: account?.name ?? null })
    .eq("id", userId);
  if (error) {
    const needsSql = /wcl_user/.test(error.message);
    return NextResponse.json({ error: needsSql ? "The site needs a one-time database update first (sql/wcl-links.sql)." : error.message }, { status: 500 });
  }
  return NextResponse.json({ account });
}
