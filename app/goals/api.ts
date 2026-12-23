import { supabase } from "../../lib/supabase";
import type { GoldSettings } from "../../lib/goldGoals";
import type { GoldLight, GoldView } from "../../lib/goldWallet";

export type Answer<T> = { ok: true; data: T } | { ok: false; signedOut: boolean; error: string };

async function call<T>(path: string, save?: GoldSettings): Promise<Answer<T>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch(path, {
      method: save ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(save ? { "Content-Type": "application/json" } : {}) },
      ...(save ? { body: JSON.stringify(save) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

export const loadGold = () => call<GoldView>("/api/goals");
export const loadGoldLight = () => call<GoldLight>("/api/goals?light=1");
export const saveGold = (s: GoldSettings) => call<GoldView>("/api/goals", s);
