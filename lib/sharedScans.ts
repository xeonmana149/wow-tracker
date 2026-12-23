// Server-only. Friends' auction house scans (2026-12-01, "if its fresher
// from other player using addon it updates ours").
//
// Each account's Forever Gold upload (/api/market/upload) carries its latest
// scan per realm and faction (webExport.scans, see the addon's Web.lua). It's
// kept one file per account in the private market bucket (scans/<userId>.json).
// /api/nodes hands each account the newest scan per realm from everyone
// else, and the tray app writes it into Forever Gold's SharedNodes.lua; the
// addon takes it only when it's newer than its own (Shared.lua).

import { supabaseAdmin } from "./supabaseAdmin";
import { getJson, getJsonOrThrow, putJson } from "./marketStore";

// One scan: when, which character, whether it covered the whole auction
// house, and its prices packed as "id,price,listed,buyout;...".
export type Scan = { t: number; by: string; full: boolean; n: number; p: string };
type UserScans = { v: 1; updated: number; who: string; realms: Record<string, Scan> };

const MAX_AGE = 3 * 86400; // the addon ignores anything older too
const MAX_REALMS = 12;
const MAX_ITEMS = 40000;
const PREFIX = process.env.MARKET_STORE_PREFIX ?? "";
const fileName = (userId: string) => `scans/${userId}.json`;
const REALM_KEY = /^[^\s"\\]{1,40}-(Alliance|Horde|Neutral)$/;
const ENTRY = /^(\d{1,7}),(\d{1,12}),(\d{1,6}),([01]?)$/;

// What the tray sent (user-controlled input) -> clean scans per realm.
export function cleanScans(raw: unknown, now = Math.floor(Date.now() / 1000)): Record<string, Scan> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, Scan> = {};
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_REALMS) break;
    if (!REALM_KEY.test(key) || !v || typeof v !== "object") continue;
    const s = v as Record<string, unknown>;
    const t = typeof s.t === "number" && Number.isFinite(s.t) ? Math.floor(s.t) : 0;
    if (t < now - MAX_AGE || t > now + 600 || typeof s.p !== "string") continue;
    const kept: string[] = [];
    for (const part of s.p.split(";")) {
      const m = ENTRY.exec(part);
      if (!m || Number(m[2]) <= 0) continue;
      kept.push(part);
      if (kept.length >= MAX_ITEMS) break;
    }
    if (!kept.length) continue;
    const by = typeof s.by === "string" ? s.by.replace(/[^\p{L}\p{N} '-]/gu, "").slice(0, 24) : "";
    out[key] = { t, by, full: s.full === true, n: kept.length, p: kept.join(";") };
  }
  return out;
}

export async function saveUserScans(userId: string, raw: unknown): Promise<void> {
  const realms = cleanScans(raw);
  if (!realms) return;
  // Keep a realm's scan from an earlier upload unless this one is newer
  // (each upload comes from one WoW folder; another may hold other realms).
  const old = (await getJsonOrThrow(fileName(userId))) as UserScans | null;
  const now = Math.floor(Date.now() / 1000);
  const merged: Record<string, Scan> = {};
  for (const [key, s] of Object.entries(old?.realms ?? {})) {
    if (s && s.t >= now - MAX_AGE) merged[key] = s;
  }
  for (const [key, s] of Object.entries(realms)) {
    if (!merged[key] || s.t >= merged[key].t) merged[key] = s;
  }
  if (!Object.keys(merged).length && !old) return;
  const { data: profile } = await supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  const file: UserScans = { v: 1, updated: now, who: profile?.display_name ?? "", realms: merged };
  await putJson(fileName(userId), file);
}

// The newest scan per realm from everyone but exceptUserId.
export async function loadSharedScans(exceptUserId: string): Promise<Record<string, Scan>> {
  const { data: files } = await supabaseAdmin.storage.from("market").list(`${PREFIX}scans`, { limit: 1000 });
  const ids = (files ?? [])
    .map((f) => f.name.replace(/\.json$/, ""))
    .filter((id) => id && id !== exceptUserId);
  const all = await Promise.all(ids.map((id) => getJson<UserScans>(fileName(id))));
  const now = Math.floor(Date.now() / 1000);
  const out: Record<string, Scan> = {};
  for (const file of all) {
    if (!file || typeof file.realms !== "object") continue;
    for (const [key, s] of Object.entries(file.realms)) {
      if (!s || s.t < now - MAX_AGE) continue;
      if (!out[key] || s.t > out[key].t) out[key] = { ...s, by: s.by || file.who || "a friend" };
    }
  }
  return out;
}
