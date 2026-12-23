"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GoldLight } from "../../lib/goldWallet";
import { Money } from "../auction/ui";
import { loadGoldLight } from "./api";

function useGold() {
  const [g, setG] = useState<GoldLight | null>(null);
  useEffect(() => {
    let alive = true;
    loadGoldLight().then((a) => {
      if (alive && a.ok) setG(a.data);
    });
    return () => {
      alive = false;
    };
  }, []);
  return g;
}

// Under "Total gold" on the dashboard
export function FreeGold() {
  const g = useGold();
  const using = g && (g.settings.floor > 0 || g.settings.goals.some((x) => !x.done));
  return (
    <Link href="/goals" className="inline-flex items-center gap-1 text-xs text-amber-300 hover:underline">
      {using ? <><Money c={g.wallet.free} /> free to spend</> : "Set a gold goal"}
    </Link>
  );
}

// On Deals: limits the list to the gold that isn't promised to anything
export function SpendFree({ active, house }: { active: number; house?: string }) {
  const g = useGold();
  const max = g ? Math.floor(g.wallet.free / 10000) : 0;
  if (!max) return null;
  return (
    <Link
      href={`/auction/deals?${new URLSearchParams({ ...(house ? { house } : {}), max: String(max) })}`}
      className={`rounded border px-2 py-0.5 ${active === max ? "border-amber-500/60 text-amber-200" : "border-neutral-700 text-gray-400 hover:text-gray-200"}`}
    >
      My free gold ({max}g)
    </Link>
  );
}
