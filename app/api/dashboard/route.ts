import { NextRequest, NextResponse } from "next/server";
import { getArmoryCharacter, renderBox, renderUrl } from "../../../lib/armory";
import { marketFor } from "../../../lib/goals";
import { flipDeals, vendorDeals, type Row } from "../../../lib/marketView";
import { reviewRuns, runSummaries, trackedCharacters } from "../../../lib/runReview";
import { supabase } from "../../../lib/supabase";
import { allRaids, wclColor, wclConfigured, wclRankings } from "../../../lib/warcraftLogs";
import type { DashboardData, DashboardParse } from "../../dashboard/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// One character's part of the dashboard: GET ?who=<id>. &part=parse is the
// raid parse on its own, since that can wait on Warcraft Logs. Everything
// here is already public on other pages.
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("who") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "No such character." }, { status: 404 });
  const { data: c, error } = await supabase.from("characters").select("name, ruleset, main_role, faction, money_copper").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Couldn't load that." }, { status: 503 });
  if (!c) return NextResponse.json({ error: "No such character." }, { status: 404 });

  if (req.nextUrl.searchParams.get("part") === "parse") {
    const metric = c.main_role === "Healer" ? "hps" : "dps";
    const ranks = wclConfigured() ? await wclRankings([{ name: c.name, ruleset: c.ruleset }], metric) : null;
    const ranked = ranks?.get(c.name.toLowerCase());
    const all = allRaids(ranked);
    return NextResponse.json({
      // No answer isn't the same as no parses
      state: !ranks ? "unavailable" : all?.best == null ? "none" : "ok",
      metric,
      best: all?.best ?? null,
      color: wclColor(all?.best),
      bosses: all?.bosses ?? 0,
      // The bosses with most room to improve, lowest first
      weakest: (ranked?.zones ?? [])
        .flatMap((z) => z.bosses.flatMap((b) => (b.rankPercent == null ? [] : [{ raid: z.zone, boss: b.boss, percent: b.rankPercent }])))
        .sort((a, b) => a.percent - b.percent)
        .slice(0, 12),
    } satisfies DashboardParse);
  }

  const name = c.name.toLowerCase();
  const safe = <T,>(what: string, p: Promise<T>) =>
    p.catch((e) => {
      console.error(`dashboard ${what}:`, e);
      return null;
    });
  const [picture, runs, market] = await Promise.all([
    safe("picture", (async () => {
      const href = renderUrl(await getArmoryCharacter(c.name, c.ruleset));
      return href ? { href, box: await renderBox(href) } : null;
    })()),
    safe("runs", (async () => {
      const [list, tracked] = await Promise.all([reviewRuns(), trackedCharacters()]);
      const mine = list.filter((r) => r.data.group.some((p) => p.name?.toLowerCase() === name)).slice(0, 5);
      return (await runSummaries(mine, tracked)).map(({ id, place, start, duration, killed, total, wipes, status }) => ({ id, place, start, duration, killed, total, wipes, status }));
    })()),
    safe("market", (async () => {
      const m = await marketFor(c.faction);
      if (!m) return null;
      const gold = c.money_copper ?? 0;
      const look = (r: Row) => ({ id: r.id, name: r.name, color: r.color, icon: r.icon });
      return {
        snapT: m.snapT,
        // Only what this character could pay for
        vendor: vendorDeals(m, 200).filter((d) => d.cost <= gold).slice(0, 2).map((d) => ({ item: look(d.row), qty: d.qty, cost: d.cost, profit: d.profit, old: d.row.vendorFrom === "old" })),
        flips: gold ? flipDeals(m, 3, gold).map((d) => ({ item: look(d.row), qty: d.qty, cost: d.cost, profit: d.profit })) : [],
      };
    })()),
  ]);
  return NextResponse.json({ picture, runs, market } satisfies DashboardData);
}
