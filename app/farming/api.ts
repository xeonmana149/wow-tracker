import type { FarmChange, FarmView } from "../../lib/farming";
import type { OpenTrip } from "../../lib/marketUser";
import { supabase } from "../../lib/supabase";

export type Answer<T> = { ok: true; data: T } | { ok: false; signedOut: boolean; error: string };

async function call<T>(path: string, change?: FarmChange): Promise<Answer<T>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch(path, {
      method: change ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(change ? { "Content-Type": "application/json" } : {}) },
      ...(change ? { body: JSON.stringify(change) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

export const loadFarm = () => call<FarmView>("/api/farming");
export const loadUnsaved = () => call<{ open: OpenTrip[] }>("/api/farming?open=1");
export const changeFarm = (c: FarmChange) => call<FarmView>("/api/farming", c);
