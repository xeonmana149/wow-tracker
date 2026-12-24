import type { Metadata } from "next";
import { findRun, kindOf, pickPlayer, reviewDetail, reviewRuns, runSummaries, trackedCharacters } from "../../lib/runReview";
import { cookies } from "next/headers";
import { WHO_COOKIE } from "../../lib/whoCookie";
import { listKind } from "../../lib/trackedLists";
import { runsLoaded } from "../../lib/runCache";
import Leaderboards, { type BoardParams } from "./Leaderboards";
import RunReview from "./review/RunReview";
import type { Kind } from "./review/model";

// Performance (2026-12-22 redesign): opens on the runs. The newest one is
// open, with the rest listed beside it; ?run= picks another, ?player= one of
// its group, ?character= lists only the runs one of our characters was in.
// ?part= opens one of its tabs, ?boss= and ?pull= one fight (the Copy link
// buttons). The boards, records and Warcraft Logs rankings that used to fill this
// page are ?view=leaderboards (app/runs/Leaderboards.tsx). Older links to
// them carry a filter (instance, zone, boss...) and still open them.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Performance · WoW Forever Tracker" };

type Search = BoardParams & { view?: string; run?: string; player?: string; character?: string; part?: string; boss?: string; pull?: string };
const BOARD_KEYS = ["instance", "zone", "metric", "boss", "role", "cls", "region", "ruleset"] as const;

export default async function PerformancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const sp = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as Search;
  if (sp.view === "leaderboards" || (!sp.run && BOARD_KEYS.some((k) => sp[k]))) return <Leaderboards sp={sp} />;

  const [all, tracked] = await Promise.all([reviewRuns(), trackedCharacters()]);
  const asked = findRun(all, sp.run);
  const kind: Kind = asked ? kindOf(asked) : sp.tab === "raids" ? "raids" : "dungeons";
  const character = tracked.find((c) => c.name.toLowerCase() === (sp.character ?? "").trim().toLowerCase())?.name ?? null;
  const ofKind = all.filter((r) => kindOf(r) === kind);
  const runs = character ? ofKind.filter((r) => r.data.group.some((p) => p.name?.toLowerCase() === character.toLowerCase())) : ofKind;
  const run = asked ?? runs[0] ?? null;
  // Without a choice, the character picked on the dashboard if they were there
  const mine = run && !sp.player && !character ? (await cookies()).get(WHO_COOKIE)?.value : null;
  const player = run ? pickPlayer(run, sp.player, character, mine && tracked.find((c) => c.id === mine)?.name) : null;

  // Our characters with a run of this kind, most runs first
  const counts = new Map<string, number>();
  const ours = new Map(tracked.map((c) => [c.name.toLowerCase(), c.name]));
  for (const r of ofKind)
    for (const p of r.data.group) {
      const n = ours.get(p.name?.toLowerCase() ?? "");
      if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
  const characters = [...counts].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

  const [list, detail] = await Promise.all([
    runSummaries(runs.slice(0, 200), tracked),
    run && player ? reviewDetail(run, all, player, tracked, await listKind()) : null,
  ]);
  return <RunReview kind={kind} runs={list} characters={characters} character={character} detail={detail} missing={!!sp.run && !asked} start={asked ? { run: asked.id, part: sp.part ?? null, boss: Number(sp.boss) || null, pull: sp.pull ? Number(sp.pull) : null } : null} failed={!runsLoaded()} />;
}
