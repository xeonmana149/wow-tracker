import { NextResponse } from "next/server";
import { playerKill, type Role } from "../../../../lib/wclRaids";

// One raider's kill and gear for the Raids board's name dropdowns
// (2026-12-10, "make it so the dropdown for gear ... works from here just
// by clicking on their name"). ?enc=&role=&name=&server=&region=
const ROLES: Role[] = ["dps", "healers", "tanks"];

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const enc = Number(q.get("enc"));
  const role = q.get("role") as Role;
  const name = q.get("name") ?? "";
  if (!enc || !ROLES.includes(role) || !name) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const kill = await playerKill(enc, role, { name, server: q.get("server") ?? "", region: q.get("region") ?? "" });
  if (!kill) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(kill, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=10800" } });
}
