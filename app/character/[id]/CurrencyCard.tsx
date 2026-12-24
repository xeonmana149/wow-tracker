import Link from "next/link";
import { currencyName, purseRows } from "../../../lib/currencies";

// What the character holds to buy gear with, from characters.pvp.purse
export default function CurrencyCard({ name, raw }: { name: string; raw: unknown }) {
  const rows = purseRows(raw)?.sort((a, b) => Number(!a.n) - Number(!b.n) || a.name.localeCompare(b.name));
  return (
    <section className="rounded bg-neutral-800 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold">Currencies</h2>
        <Link href="/encyclopedia/currencies" className="text-xs text-amber-300 hover:underline">What they buy</Link>
      </div>
      {!rows ? (
        <p className="mt-2 text-sm text-gray-400">Not known yet. This fills in once {name} logs in with tracker addon 1.9.34 or newer, then syncs.</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-sm text-gray-400">None yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-neutral-700/60 text-sm">
          {rows.map((r) => (
            <li key={r.name} className={`flex justify-between gap-3 py-1 ${r.n ? "" : "text-gray-500"}`}>
              <span>{currencyName(r.name, 2)}</span>
              <span className="tabular-nums">{r.n.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
