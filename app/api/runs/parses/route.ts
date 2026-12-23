import { NextRequest, NextResponse } from "next/server";
import type { KillRank, Parses } from "../../../runs/review/model";
import { identify } from "../../../../lib/runClass";
import { findRun, metricFor, reviewRuns, serverOf, trackedCharacters } from "../../../../lib/runReview";
import { isRaid } from "../../../../lib/runs";
import { supabase } from "../../../../lib/supabase";
import { RAID_ZONES, WCL_URL, wclConfigured } from "../../../../lib/warcraftLogs";
import { characterHistory, nameKey, runWclParses, type RankedKill } from "../../../../lib/wclRaids";

// Warcraft Logs' numbers for one player in one stored raid (2026-12-22, the
// Performance page): GET ?run=<id>&player=<name>. Asked for after the page
// shows, so a run never waits on Warcraft Logs. Only players of stored
// raids can be asked about, and answers are cached (lib/wclRaids), because
// rankings come out of an allowance of about 300 points an hour that the
// whole site shares: ~14 for a player's raid history, ~17 for a run's fights.
// So the fights, one answer for the whole group, are what everyone's parses
// come from, and only our own characters get the history: clicking through
// a raid's 20 players would otherwise use up the hour.
export const maxDuration = 60;

const DAY = 86400_000;
// The report a run was found in through one player, for the others in it
const reportOf = new Map<string, string>();

export async function GET(req: NextRequest) {
  const runs = await reviewRuns();
  const run = findRun(runs, req.nextUrl.searchParams.get("run") ?? undefined);
  const want = (req.nextUrl.searchParams.get("player") ?? "").trim().toLowerCase();
  const player = run?.data.group.find((p) => p.name && p.name.toLowerCase() === want);
  if (!run || !player || !isRaid(run)) return NextResponse.json({ error: "No such raid or player." }, { status: 404 });

  const tracked = await trackedCharacters();
  const byName = new Map(tracked.map((c) => [c.name.toLowerCase(), c]));
  const me = byName.get(want);
  const metric = metricFor(run, player.name, me?.class ?? identify(player).cls);
  const out: Parses = { status: "ok", metric, profile: null, history: !!me, bestAvg: null, medianAvg: null, kills: 0, bosses: [], pulls: {}, fights: {}, group: {} };
  if (!wclConfigured()) return NextResponse.json({ ...out, status: "off" } satisfies Parses);

  const place = nameKey(run.instance.replace(/^the /i, "").replace(/'s lair$/i, ""));
  const zone = RAID_ZONES.find((z) => nameKey(z.name) === place);
  // A new raid is still being uploaded and ranked; an old one hardly moves
  const minutes = Date.now() - Date.parse(run.ended_at) < 2 * DAY ? 30 : 720;
  let failed = false;
  const history = zone && me
    ? await characterHistory(player.name, serverOf(player, me?.ruleset), metric, zone.id, minutes).catch((e) => {
        failed = true;
        console.error(String(e));
        return null;
      })
    : null;
  if (history?.stale) failed = true; // an earlier answer: this raid may not be in it

  const shown = (k: RankedKill): KillRank => ({ at: k.at, percent: k.percent, today: k.today, pool: k.pool, amount: k.amount, seconds: k.seconds, spec: k.spec, url: k.url });
  let code: string | null = null;
  if (history) {
    out.profile = `${WCL_URL}/character/id/${history.id}`;
    out.bosses = history.bosses.map((b) => ({ id: b.id, name: b.name, kills: b.kills, best: b.best, median: b.median, ranks: b.ranks.map(shown) }));
    const ranked = history.bosses.filter((b) => b.best !== null);
    const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
    out.bestAvg = mean(ranked.map((b) => b.best!));
    out.medianAvg = mean(ranked.flatMap((b) => b.median ?? []));
    out.kills = history.bosses.reduce((n, b) => n + b.kills, 0);
    run.data.bosses.forEach((pull, index) => {
      if (!pull.kill) return;
      const k = history.bosses
        .find((b) => b.id === pull.id || nameKey(b.name) === nameKey(pull.name))
        ?.ranks.find((r) => Math.abs(r.at - pull.start * 1000) < 120_000);
      if (!k) return;
      out.pulls[index] = shown(k);
      if (k.url) out.fights[index] = k.url;
      code ??= k.code;
    });
  }

  // Everyone's parses in this run's fights: from the report pasted on the
  // run, the one the player's own kills are in, or the group's reports
  const copies = [run, ...run.alsoLoggedBy].flatMap((r) => [r.id, ...(r.parts ?? [])]);
  const memberIds = [...new Set(run.data.group.flatMap((p) => byName.get(p.name?.toLowerCase() ?? "")?.user_id ?? []))];
  const [reports, profiles] = await Promise.all([
    supabase.from("instance_runs").select("wcl_report").in("id", copies),
    memberIds.length ? supabase.from("profiles").select("wcl_user_id").in("id", memberIds) : null,
  ]);
  if (code) reportOf.set(run.id, code);
  let unanswered = false;
  const pasted = ((reports.data ?? []) as { wcl_report: string | null }[]).find((r) => r.wcl_report)?.wcl_report ?? null;
  const wclUserIds = ((profiles?.data ?? []) as { wcl_user_id: number | null }[]).flatMap((p) => p.wcl_user_id ?? []);
  const fights = await runWclParses(run, { report: pasted ?? code ?? reportOf.get(run.id), wclUserIds, memberIds, onFail: () => (unanswered = true) }).catch(() => []);
  for (const f of fights) {
    out.fights[f.index] ??= f.url;
    for (const p of f.parses) {
      (out.group[nameKey(p.player)] ??= []).push({ index: f.index, percent: p.percent, metric: p.metric });
      const pull = run.data.bosses[f.index];
      if (nameKey(p.player) === nameKey(player.name) && p.metric === metric && !out.pulls[f.index])
        out.pulls[f.index] = { at: pull.start * 1000, percent: p.percent, today: null, pool: p.pool, amount: p.amount, seconds: pull.duration, spec: p.spec, url: f.url };
    }
  }
  // The same numbers for the player in both places: their own are unrounded
  const own = Object.entries(out.pulls);
  if (own.length) out.group[nameKey(player.name)] = own.map(([index, k]) => ({ index: Number(index), percent: k.percent, metric }));
  const mine = Object.keys(out.pulls).length;
  if ((failed || unanswered) && !mine) out.status = "busy";
  return NextResponse.json(out, { headers: { "cache-control": out.status === "ok" && !failed && !unanswered ? "private, max-age=120" : "no-store" } });
}
