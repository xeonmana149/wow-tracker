import { supabase } from "../../lib/supabase";
import type { PrepView } from "../../lib/raidPrep";

export type Reply = { ok: true; data: PrepView } | { ok: false; signedOut: boolean; error: string };

export async function callRaids(method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown, brief = false): Promise<Reply> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch(`/api/raids${brief ? "?brief=1" : ""}`, {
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

export const when = (t: number) => new Date(t * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
