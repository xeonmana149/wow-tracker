// Server only. "Connect Warcraft Logs" (2026-12-11, "thats not really
// linking if I have to paste a warcraft log report every time"): signing in
// on Warcraft Logs with its OAuth authorization code flow
// (https://www.warcraftlogs.com/api/docs). The login it hands back is kept
// in wcl_tokens (sql/wcl-tokens.sql; server only) and used on Warcraft
// Logs' user API, which also sees that person's private reports.
//
// The site's sign-in return address, <site>/api/wcl/callback, must be
// listed under the Warcraft Logs API client's redirect URLs.
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "./supabaseAdmin";

const AUTHORIZE = "https://www.warcraftlogs.com/oauth/authorize";
const TOKEN = "https://www.warcraftlogs.com/oauth/token";
// Forever's reports are on its own host; a login from www. works there (2026-12-18)
export const USER_API = "https://forever.warcraftlogs.com/api/v2/user";

const secret = () => process.env.WCL_CLIENT_SECRET ?? "";
const basic = () => `Basic ${Buffer.from(`${process.env.WCL_CLIENT_ID}:${process.env.WCL_CLIENT_SECRET}`).toString("base64")}`;
export const redirectUri = (origin: string) => `${origin}/api/wcl/callback`;

// The state carries which site user is connecting, signed so it can't be
// forged, and expires after 15 minutes
export function makeState(userId: string): string {
  const body = `${userId}.${Date.now() + 15 * 60_000}.${randomBytes(8).toString("hex")}`;
  const sig = createHmac("sha256", secret()).update(body).digest("hex");
  return Buffer.from(`${body}.${sig}`).toString("base64url");
}
export function readState(state: string): string | null {
  let raw: string;
  try {
    raw = Buffer.from(state, "base64url").toString();
  } catch {
    return null;
  }
  const i = raw.lastIndexOf(".");
  if (i < 0) return null;
  const body = raw.slice(0, i);
  const sig = Buffer.from(raw.slice(i + 1), "hex");
  const want = createHmac("sha256", secret()).update(body).digest();
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  const [userId, until] = body.split(".");
  return Number(until) > Date.now() ? userId : null;
}

export function authorizeUrl(origin: string, userId: string) {
  const q = new URLSearchParams({
    client_id: process.env.WCL_CLIENT_ID ?? "",
    redirect_uri: redirectUri(origin),
    response_type: "code",
    state: makeState(userId),
  });
  return `${AUTHORIZE}?${q}`;
}

type TokenAnswer = { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
async function tokenRequest(params: Record<string, string>): Promise<TokenAnswer> {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  return (await res.json().catch(() => ({}))) as TokenAnswer;
}

export async function userGql<T>(accessToken: string, query: string): Promise<T> {
  const res = await fetch(USER_API, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Warcraft Logs user API: HTTP ${res.status}`);
  const j = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (j.errors?.length || !j.data) throw new Error(`Warcraft Logs user API: ${j.errors?.[0]?.message ?? "no data"}`);
  return j.data;
}

// Finishes signing in: swaps the code for a login, finds whose account it
// is and saves both. Returns the Warcraft Logs account name.
export async function connect(origin: string, userId: string, code: string): Promise<string> {
  const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
  if (!t.access_token) throw new Error(t.error ?? "Warcraft Logs didn't sign you in.");
  const me = await userGql<{ userData: { currentUser: { id: number; name: string } | null } }>(t.access_token, "{ userData { currentUser { id name } } }");
  const account = me.userData.currentUser;
  if (!account) throw new Error("Warcraft Logs didn't say whose account it is.");
  const { error } = await supabaseAdmin.from("wcl_tokens").upsert({
    user_id: userId,
    wcl_user_id: account.id,
    wcl_user_name: account.name,
    access_token: t.access_token,
    refresh_token: t.refresh_token ?? null,
    expires_at: t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(/wcl_tokens/.test(error.message) ? "The site needs a one-time database update first (sql/wcl-tokens.sql)." : error.message);
  await supabaseAdmin.from("profiles").update({ wcl_user_id: account.id, wcl_user_name: account.name }).eq("id", userId);
  return account.name;
}

export async function disconnect(userId: string) {
  await supabaseAdmin.from("wcl_tokens").delete().eq("user_id", userId);
  await supabaseAdmin.from("profiles").update({ wcl_user_id: null, wcl_user_name: null }).eq("id", userId);
}

// A site user's Warcraft Logs login, renewed when it has run out and a
// refresh token came with it; null when they haven't connected (or it ran
// out for good - they connect again)
export async function userAccess(userId: string): Promise<{ token: string; wclUserId: number } | null> {
  const { data } = await supabaseAdmin
    .from("wcl_tokens")
    .select("wcl_user_id, access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const expired = data.expires_at && Date.parse(data.expires_at) < Date.now() + 60_000;
  if (!expired) return { token: data.access_token, wclUserId: data.wcl_user_id };
  if (!data.refresh_token) return null;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: data.refresh_token });
  if (!t.access_token) return null;
  await supabaseAdmin
    .from("wcl_tokens")
    .update({
      access_token: t.access_token,
      refresh_token: t.refresh_token ?? data.refresh_token,
      expires_at: t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  return { token: t.access_token, wclUserId: data.wcl_user_id };
}
