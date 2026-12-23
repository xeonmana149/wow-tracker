import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { loadSharedScans, type Scan } from "../../../lib/sharedScans";

// Friends' auction house scans for Forever Gold: the newest one per realm and
// faction from everyone else (lib/sharedScans.ts). The tray app asks with the
// account's sync token about every 20 minutes and writes the answer into
// Forever Gold's SharedNodes.lua.
//
// It also carried friends' gathering spots until Forever Gold 1.12.21 dropped
// them. `maps` stays, empty, because the tray app expects it.
//
// POST { token } -> { made, maps: {},
//                     scans: { [realmKey]: { t, by, full, n, p } } }
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  let body: { token?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return NextResponse.json({ error: "Missing token" }, { status: 400 });
  const { data: row } = await supabaseAdmin.from("user_sync_tokens").select("user_id").eq("token", token).maybeSingle();
  if (!row) return NextResponse.json({ error: "Unknown sync token" }, { status: 401 });

  const scans = await loadSharedScans(row.user_id).catch((e): Record<string, Scan> => {
    console.warn("shared scans not loaded:", e instanceof Error ? e.message : e);
    return {};
  });
  return NextResponse.json({ made: Math.floor(Date.now() / 1000), maps: {}, scans });
}
