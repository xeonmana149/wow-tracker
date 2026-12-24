"use client";

import { useEffect, useMemo, useState } from "react";
import type { FarmView } from "../../lib/farming";
import type { PlannerData } from "../../lib/goalTypes";
import type { PrepView } from "../../lib/raidPrep";
import type { VoteView } from "../../lib/runVotes";
import { loadFarm } from "../farming/api";
import { callVotes } from "../planner/useVotes";
import { callRaids } from "../raids/api";
import { useListKind } from "../ListToggle";
import { loadPlanner } from "./plannerData";
import { tonight, type Want } from "./tonightPlan";
import type { DashboardData, DashboardParse } from "./types";

type Mine = { farm: FarmView | null; votes: VoteView | null; raids: PrepView | null; now: number };

// What Tonight works from, and its suggestions for one character. A new
// `round` asks for all of it again, keeping the last answer until it's in.
export function useTonight({ characterId, market, parse, minutes, want, round = 0 }: { characterId: string; market: DashboardData["market"]; parse: DashboardParse | null; minutes: number; want: Want; round?: number }) {
  const kind = useListKind();
  const [data, setData] = useState<PlannerData | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadPlanner(kind).then((d) => { if (alive) { setData(d); setFailed(false); } }, () => alive && setFailed(true));
    return () => { alive = false; };
  }, [round, kind]);
  useEffect(() => {
    let alive = true;
    // Each is left out if it can't be had; the rest still stands
    Promise.all([loadFarm(), callVotes(), callRaids("GET", undefined, true)]).then(
      ([f, v, r]) => alive && setMine({ farm: f.ok ? f.data : null, votes: v.ok ? v.data : null, raids: r.ok ? r.data : null, now: Date.now() / 1000 })
    );
    return () => {
      alive = false;
    };
  }, [round]);

  const me = data?.people.find((p) => p.id === characterId) ?? null;
  const ideas = useMemo(() => (data && me && mine ? tonight({ me, data, minutes, market, parse, ...mine }, want) : null), [data, me, mine, minutes, market, parse, want]);
  return { data, me, mine, ideas, failed: failed && !data };
}
