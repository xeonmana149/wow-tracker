import type { RenderBox } from "../../lib/armory";
import type { StatusKind } from "../runs/review/model";

export type DealItem = { id: number; name: string; color: string; icon: string | null };
export type DashboardDeal = { item: DealItem; qty: number; cost: number; profit: number; old?: boolean }; // old: the vendor price can't be rechecked
export type DashboardRun = { id: string; place: string; start: string; duration: number; killed: number; total: number | null; wipes: number; status: StatusKind };
// null = that part couldn't load (or there's no picture)
export type DashboardData = {
  picture: { href: string; box: RenderBox | null } | null;
  runs: DashboardRun[] | null;
  market: { snapT: number; vendor: DashboardDeal[]; flips: DashboardDeal[] } | null;
};
export type DashboardParse = { state: "ok" | "none" | "unavailable"; metric: "dps" | "hps"; best: number | null; color: string; bosses: number; weakest: { raid: string; boss: string; percent: number }[] };
