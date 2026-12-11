import { NextRequest, NextResponse } from "next/server";
import { connect, readState } from "../../../../lib/wclUser";

// Where Warcraft Logs sends the browser back after signing in (2026-12-11).
// Saves the login and returns to the account page with how it went.
export async function GET(req: NextRequest) {
  const back = (q: Record<string, string>) => NextResponse.redirect(new URL(`/account?${new URLSearchParams(q)}`, req.nextUrl.origin));
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back({ wcl: "error", reason: "Warcraft Logs sign-in was cancelled." });
  const userId = readState(p.get("state") ?? "");
  const code = p.get("code");
  if (!userId || !code) return back({ wcl: "error", reason: "That sign-in link ran out. Try again." });
  try {
    const name = await connect(req.nextUrl.origin, userId, code);
    return back({ wcl: "linked", name });
  } catch (e) {
    return back({ wcl: "error", reason: e instanceof Error ? e.message : "Couldn't connect Warcraft Logs." });
  }
}
