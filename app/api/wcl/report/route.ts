import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { reportCode, reportInfo } from "../../../../lib/wclRaids";

// Saves a Warcraft Logs report link on a raid run (2026-12-11), so the
// run page shows that report's real parses. Anyone with a character in
// the run's group may set or clear it.
//
// POST { runId, url } (url "" clears). Authorization: Bearer <access token>.
export async function POST(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(jwt);
  const userId = auth?.user?.id;
  if (!userId) return NextResponse.json({ error: "Log in first." }, { status: 401 });

  let body: { runId?: string; url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const runId = typeof body.runId === "string" ? body.runId : "";
  const url = typeof body.url === "string" ? body.url.trim() : "";
  const { data: run } = await supabaseAdmin.from("instance_runs").select("id, user_id, data").eq("id", runId).maybeSingle();
  if (!run) return NextResponse.json({ error: "Run not found." }, { status: 404 });

  // In the group: the run's uploader, or a character of the caller's in it
  if (run.user_id !== userId) {
    const names = ((run.data as { group?: { name?: string }[] })?.group ?? []).map((p) => p.name).filter(Boolean) as string[];
    const { data: mine } = await supabaseAdmin.from("characters").select("id").eq("user_id", userId).in("name", names.length ? names : ["-"]);
    if (!mine?.length) return NextResponse.json({ error: "Only people in this raid can add its report." }, { status: 403 });
  }

  let code: string | null = null;
  if (url) {
    code = reportCode(url);
    if (!code) return NextResponse.json({ error: "That isn't a Warcraft Logs report link." }, { status: 400 });
    let info;
    try {
      info = await reportInfo(code);
    } catch {
      return NextResponse.json({ error: "Couldn't reach Warcraft Logs. Try again in a bit." }, { status: 502 });
    }
    if (!info) return NextResponse.json({ error: "Warcraft Logs has no report with that link." }, { status: 404 });
    if (!info.kills.length) return NextResponse.json({ error: "That report has no boss kills." }, { status: 400 });
  }
  const { error } = await supabaseAdmin.from("instance_runs").update({ wcl_report: code }).eq("id", runId);
  if (error) {
    const needsSql = /wcl_report/.test(error.message);
    return NextResponse.json({ error: needsSql ? "The site needs a one-time database update first (sql/wcl-links.sql)." : error.message }, { status: 500 });
  }
  return NextResponse.json({ code });
}
