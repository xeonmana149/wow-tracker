import { NextRequest, NextResponse } from "next/server";
import { attachGroupSessions } from "../../../lib/runAddon";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { cleanRun, instanceName } from "../../../lib/runs";
import { isWorldZone } from "../../../lib/instanceMaps";

// Dungeon and raid runs from the tray app (combatlog.js), one row each in
// instance_runs (sql/instance-runs.sql). A run belongs to whoever logged
// it: the character on this account whose name matches the log's "you".
//
// POST { token, runs: [...] } -> { stored: [run keys now on the site], skipped: [{ key, reason }] }
// Keys already stored count as stored, so the tray app stops resending them.
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  let body: { token?: string; runs?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return NextResponse.json({ error: "Missing token" }, { status: 400 });
  const { data: row } = await supabaseAdmin.from("user_sync_tokens").select("user_id").eq("token", token).maybeSingle();
  if (!row) return NextResponse.json({ error: "Unknown sync token" }, { status: 401 });
  const userId: string = row.user_id;

  const runs = (Array.isArray(body.runs) ? body.runs : []).slice(0, 10).map(cleanRun);
  const { data: characters } = await supabaseAdmin.from("characters").select("id, name").eq("user_id", userId);
  const byName = new Map((characters ?? []).map((c) => [String(c.name).toLowerCase(), c.id as string]));

  // What other runs on a map are called, for a map id instanceMaps.ts
  // doesn't list yet that came in under a world zone's name
  const known = new Map<number, string | null>();
  const knownName = async (mapId: number | null | undefined) => {
    if (mapId == null || mapId === 0) return null;
    if (!known.has(mapId)) {
      const { data } = await supabaseAdmin.from("instance_runs").select("instance").eq("instance_id", mapId).limit(50);
      known.set(mapId, (data ?? []).map((r) => String(r.instance)).find((n) => !isWorldZone(n)) ?? null);
    }
    return known.get(mapId) ?? null;
  };

  const stored: string[] = [];
  const skipped: { key: string; reason: string }[] = [];
  for (const run of runs) {
    if (!run) {
      skipped.push({ key: "?", reason: "unreadable run" });
      continue;
    }
    // No boss killed: not a run (2026-12-04, "don't include any instance
    // enters if I didn't even kill one boss in it"). Trays before 2.2.72
    // still send these, so they're answered as stored and never resent.
    if (!Array.isArray(run.bosses) || !run.bosses.some((b) => b && b.kill)) {
      stored.push(run.key);
      continue;
    }
    const characterId = run.logger ? byName.get(run.logger.name.toLowerCase()) : undefined;
    if (!characterId) {
      // Not a character on this account (yet): try again on a later sync
      skipped.push({ key: run.key, reason: `no character named ${run.logger?.name ?? "?"} on this account` });
      continue;
    }
    const data = { group: run.group, bosses: run.bosses, deaths: run.deaths, ...(run.rezzes ? { rezzes: run.rezzes } : {}) };
    // Per-boss spell lists (tray 2.2.85+) are the first thing to go when a
    // big raid would be too large; the whole-run breakdown stays
    if (JSON.stringify(data).length > 400_000) {
      data.bosses = run.bosses.map((b) => ({
        ...b,
        players: b.players.map(({ name, damage, healing, taken, deaths }) => ({ name, damage, healing, taken, deaths })),
      }));
    }
    if (JSON.stringify(data).length > 400_000) {
      skipped.push({ key: run.key, reason: "too large" });
      continue;
    }
    // A fuller read of the same run replaces the older, shorter one
    // (2026-12-11: the tray now keeps raid wipes before the first kill, so a
    // run can come back starting earlier under a new key)
    const startedAt = new Date(run.start * 1000).toISOString();
    const endedAt = new Date(run.end * 1000).toISOString();
    await supabaseAdmin
      .from("instance_runs")
      .delete()
      .eq("user_id", userId)
      .eq("character_id", characterId)
      .eq("instance_id", run.instanceId)
      .neq("run_key", run.key)
      .gte("started_at", startedAt)
      .lte("ended_at", endedAt);
    const { error } = await supabaseAdmin.from("instance_runs").upsert(
      {
        run_key: run.key,
        user_id: userId,
        character_id: characterId,
        instance: instanceName(run.instance, run.instanceId, await knownName(run.instanceId)),
        instance_id: run.instanceId,
        difficulty: run.difficulty,
        kind: run.kind,
        started_at: startedAt,
        ended_at: endedAt,
        duration_s: Math.round(run.duration),
        kills: run.kills,
        bosses_killed: run.bosses.filter((b) => b.kill).length,
        deaths: run.deaths.length,
        group_size: run.group.length,
        data,
      },
      { onConflict: "run_key", ignoreDuplicates: true }
    );
    if (error) {
      console.warn("run not stored:", error.message);
      skipped.push({ key: run.key, reason: "database error" });
      continue;
    }
    stored.push(run.key);
    // What the group's addons saw in this run (loot, rolls, gold, quests)
    try {
      await attachGroupSessions(supabaseAdmin, run.group.map((p) => p.name));
    } catch (e) {
      console.warn("run sessions not attached:", e);
    }
  }
  return NextResponse.json({ stored, skipped });
}
