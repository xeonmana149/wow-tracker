"use client";

import Link from "next/link";
import { useAlerts } from "./useAlerts";

// A line on the dashboard when a price alert is true right now
export default function AlertNotice() {
  const hits = useAlerts().view?.alerts.filter((a) => a.state?.hit) ?? [];
  if (!hits.length) return null;
  const names = [...new Set(hits.map((a) => a.look.name))];
  return (
    <Link href="/auction/alerts" className="mt-4 block rounded-lg border border-amber-700/60 bg-neutral-900/85 p-3 font-semibold text-amber-200 hover:underline">
      {names.length === 1 ? "Price alert" : "Price alerts"}: {names.slice(0, 3).join(", ")}{names.length > 3 ? ` and ${names.length - 3} more` : ""}
    </Link>
  );
}
