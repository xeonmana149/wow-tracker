import type { Metadata } from "next";
import Link from "next/link";
import { findItems, itemLooks } from "../../lib/goldWallet";
import { getMarket } from "../../lib/marketView";
import { ItemIcon } from "../auction/ui";
import GoldGoals from "./GoldGoals";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gold Goals · WoW Forever Tracker" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function GoalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const id = Number(one(sp.item));
  const wantItem = Number.isInteger(id) && id > 0;
  const m = q || wantItem ? await getMarket(null).catch(() => null) : null;
  const [found, looks] = await Promise.all([q ? findItems(m, q) : null, wantItem ? itemLooks([id], m) : null]);
  const pick = looks?.get(id) ?? null;
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Gold Goals</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Choose what you&apos;re saving for and set gold aside for it. Whatever is left is free to spend. Only you can see this page, and nothing here moves gold in the game.</p>
      {found && (
        <section className="mt-4" aria-label="Search results">
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {found.map((r) => (
              <li key={r.id}>
                <Link href={`/goals?item=${r.id}`} className="flex items-center gap-3 rounded border border-neutral-700 bg-neutral-900/80 p-3 hover:border-amber-500/60">
                  <ItemIcon src={r.icon} size={28} />
                  <span className="truncate font-semibold" style={{ color: r.color }}>{r.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          {!found.length && <p className="text-gray-400">No item here is called &quot;{q}&quot;. You can still add it below with your own price.</p>}
        </section>
      )}
      <GoldGoals pick={pick} />
    </main>
  );
}
