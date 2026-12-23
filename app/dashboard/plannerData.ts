import type { PlannerData } from "../../lib/goalTypes";

// The planner's data, asked for once however many parts of the page use it
let kept: { at: number; data: Promise<PlannerData> } | null = null;
export function loadPlanner(): Promise<PlannerData> {
  if (kept && Date.now() - kept.at < 2 * 60_000) return kept.data;
  const entry = { at: Date.now(), data: fetch("/api/planner").then((r) => (r.ok ? r.json() : Promise.reject(new Error("planner")))) };
  kept = entry;
  entry.data.catch(() => {
    if (kept === entry) kept = null;
  });
  return entry.data;
}
