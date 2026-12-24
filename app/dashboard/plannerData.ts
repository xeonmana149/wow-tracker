import type { ListKind } from "../../lib/bisSlots";
import type { PlannerData } from "../../lib/goalTypes";

// The planner's data, asked for once however many parts of the page use it
const kept = new Map<ListKind, { at: number; data: Promise<PlannerData> }>();
export function loadPlanner(kind: ListKind): Promise<PlannerData> {
  const had = kept.get(kind);
  if (had && Date.now() - had.at < 2 * 60_000) return had.data;
  const entry = { at: Date.now(), data: fetch(`/api/planner?list=${kind}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("planner")))) };
  kept.set(kind, entry);
  entry.data.catch(() => {
    if (kept.get(kind) === entry) kept.delete(kind);
  });
  return entry.data;
}
