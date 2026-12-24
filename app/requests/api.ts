import { supabase } from "../../lib/supabase";
import type { RequestView } from "../../lib/craftRequests";

export type Mine = { me: string; requests: RequestView[]; characters: string[] };
export type Answer = { ok: true; data: Mine } | { ok: false; signedOut: boolean; error: string };

// One call to /api/requests as the signed-in visitor. Every call answers
// with the whole list, so the page never shows an old one.
export async function callRequests(method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch("/api/requests", {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}
