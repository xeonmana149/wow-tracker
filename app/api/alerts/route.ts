import { NextRequest, NextResponse } from "next/server";
import { cleanAlerts } from "../../../lib/priceAlerts";
import { alertView, saveAlerts } from "../../../lib/priceAlertStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// The signed-in visitor's own price alerts. Needs their Supabase session
// token (Authorization: Bearer <access token>).
//   GET   the alerts, each checked against the latest snapshot
//   PUT   saves { rev, alerts }, answers with the same as GET

export const maxDuration = 60;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function handle(req: NextRequest) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const user = jwt ? (await supabaseAdmin.auth.getUser(jwt)).data?.user?.id : null;
  if (!user) return reply({ error: "Log in first." }, 401);
  try {
    if (req.method === "PUT") {
      const next = cleanAlerts(await req.json().catch(() => null));
      if (!next) return reply({ error: "Something in that alert isn't valid." }, 400);
      if (!(await saveAlerts(user, next))) return reply({ error: "Your alerts were changed in another tab. Refresh, then try again." }, 409);
    }
    return reply(await alertView(user));
  } catch (e) {
    console.error("price alerts:", e);
    return reply({ error: "That didn't work. Try again in a minute." }, 500);
  }
}

export const GET = handle;
export const PUT = handle;
