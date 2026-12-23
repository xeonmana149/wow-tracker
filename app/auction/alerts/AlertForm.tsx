"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_ALERTS, MAX_PRICE, type AlertDir, type PriceAlert } from "../../../lib/priceAlerts";
import type { AlertRow } from "../../../lib/priceAlertStore";
import { Money, Panel } from "../ui";
import { useAlerts } from "./useAlerts";

const field = "rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm text-gray-100";

// On an item's Auction House page
export default function AlertPanel({ item, house, cheapest }: { item: number; house: number; cheapest: number }) {
  const { view, problem, busy, add, remove } = useAlerts();
  return (
    <Panel>
      <h3 className="font-semibold text-gray-200">Price alert</h3>
      {problem?.signedOut ? (
        <p className="mt-1 text-sm text-gray-400"><Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to be told when the price changes.</p>
      ) : (
        <>
          {problem && <p role="alert" className="mt-1 text-sm text-red-300">{problem.error}</p>}
          {view ? <AlertForm cheapest={cheapest} full={view.alerts.length >= MAX_ALERTS} busy={busy} add={(a) => add({ ...a, item, house })} /> : !problem && <p className="mt-1 text-sm text-gray-400">Loading...</p>}
          {view && <AlertList rows={view.alerts.filter((a) => a.item === item && a.house === house)} busy={busy} remove={remove} />}
        </>
      )}
    </Panel>
  );
}

export function AlertForm({ cheapest, full, busy, add }: { cheapest: number; full: boolean; busy: boolean; add: (a: Pick<PriceAlert, "dir" | "price" | "qty">) => Promise<boolean> }) {
  const [dir, setDir] = useState<AlertDir>("below");
  const [gold, setGold] = useState("");
  const [qty, setQty] = useState("1");
  const price = Math.round(Number(gold || 0) * 10000);
  const n = dir === "above" ? 1 : Number(qty);
  const good = price > 0 && price <= MAX_PRICE && Number.isInteger(n) && n >= 1 && n <= 100000;
  if (full) return <p className="mt-1 text-sm text-gray-400">You have {MAX_ALERTS} alerts, which is the most there can be. <Link href="/auction/alerts" className="text-amber-300 hover:underline">Remove one</Link> to add another.</p>;
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (good && (await add({ dir, price, qty: n }))) setGold("");
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-gray-400">Tell me when it&apos;s
        <select value={dir} onChange={(e) => setDir(e.target.value as AlertDir)} className={field}>
          <option value="below">This price or less (buying)</option>
          <option value="above">This price or more (selling)</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-gray-400">Gold each
        <input type="number" required min={0.0001} step="0.0001" value={gold} onChange={(e) => setGold(e.target.value)} placeholder={cheapest ? String(cheapest / 10000) : ""} className={`${field} w-28`} />
      </label>
      {dir === "below" && (
        <label className="flex flex-col gap-1 text-xs text-gray-400">At least this many
          <input type="number" required min={1} max={100000} value={qty} onChange={(e) => setQty(e.target.value)} className={`${field} w-24`} />
        </label>
      )}
      <button type="submit" disabled={busy || !good} className="tab-btn tab-btn-active disabled:opacity-50">Add alert</button>
      {price > 0 && good && <span className="pb-2 text-sm text-gray-300"><Money c={price} /> each</span>}
    </form>
  );
}

export function AlertList({ rows, busy, remove, named }: { rows: AlertRow[]; busy: boolean; remove: (id: string) => void; named?: (r: AlertRow) => React.ReactNode }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-3 text-sm">
      {rows.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-800 py-2">
          {named?.(a)}
          <span className="inline-flex flex-wrap items-center gap-1.5 text-gray-300">
            <Money c={a.price} /> or {a.dir === "below" ? "less" : "more"}{a.qty > 1 ? ` · at least ${a.qty.toLocaleString("en-US")}` : ""}
          </span>
          <span className="inline-flex flex-wrap items-center gap-1.5 text-gray-400">
            {!a.state ? "No prices right now" : a.state.cheapest === null ? "None listed" : <>Cheapest now <Money c={a.state.cheapest} />{a.dir === "below" && a.qty > 1 && a.state.available > 0 ? `· ${a.state.available.toLocaleString("en-US")} at your price` : ""}</>}
          </span>
          {a.state?.hit && <span className="rounded border border-emerald-500/50 px-1.5 py-0.5 text-xs text-emerald-300">{a.dir === "below" ? "Buy now" : "Sell now"}</span>}
          <button type="button" disabled={busy} onClick={() => remove(a.id)} className="ml-auto text-xs text-gray-400 hover:text-red-300">Remove</button>
        </li>
      ))}
    </ul>
  );
}
