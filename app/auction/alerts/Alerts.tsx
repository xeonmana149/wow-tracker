"use client";

import Link from "next/link";
import type { AlertRow } from "../../../lib/priceAlertStore";
import { ago, Empty, ItemIcon, Panel } from "../ui";
import { AlertList } from "./AlertForm";
import { useAlerts } from "./useAlerts";

const named = (a: AlertRow) => (
  <Link href={`/auction/item/${a.item}?house=${a.house}`} className="inline-flex min-w-0 items-center gap-2 hover:underline sm:w-64">
    <ItemIcon src={a.look.icon} size={24} />
    <span className="truncate font-semibold" style={{ color: a.look.color }}>{a.look.name}</span>
  </Link>
);

export default function Alerts() {
  const { view, problem, busy, remove } = useAlerts();
  if (problem?.signedOut) return <Empty><Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to set price alerts.</Empty>;
  if (!view) return problem ? <Empty>{problem.error}</Empty> : <p className="text-sm text-gray-400">Loading your alerts...</p>;
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-gray-400">
        To add one, open an item&apos;s page and use its Price alert box. Prices come from Blizzard&apos;s hourly snapshot{view.snapT ? `, last updated ${ago(view.snapT)}` : ""}. The tracker app shows a Windows popup when an alert comes true, while it&apos;s running.
      </p>
      {problem && <p role="alert" className="text-sm text-red-300">{problem.error}</p>}
      {view.alerts.length ? (
        <Panel><AlertList rows={[...view.alerts].sort((a, b) => Number(b.state?.hit ?? false) - Number(a.state?.hit ?? false) || a.look.name.localeCompare(b.look.name))} busy={busy} remove={remove} named={named} /></Panel>
      ) : (
        <Empty>No alerts yet. <Link href="/auction" className="text-amber-300 hover:underline">Search for an item</Link> to add one.</Empty>
      )}
    </div>
  );
}
