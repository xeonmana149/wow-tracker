"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { iconUrlForFileId, wowIconUrl } from "../../lib/icons";
import type { PrebisInfo } from "../../lib/bisSlots";
import { ItemIcon, Money } from "../auction/ui";

type Item = { id: number; name: string; quality_color: string | null; icon: number | null; icon_name: string | null };
type Answer = { q: string; items: Item[]; prices: Record<number, PrebisInfo>; house: string | null; failed: boolean };

// Type an item, see what it goes for
export default function PriceCheck({ faction }: { faction: string | null }) {
  const [query, setQuery] = useState("");
  const [got, setGot] = useState<Answer | null>(null);
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const stop = new AbortController();
    const get = (url: string) => fetch(url, { signal: stop.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    const wait = setTimeout(async () => {
      try {
        const items = ((await get(`/api/search?q=${encodeURIComponent(q)}`)).items as Item[]).slice(0, 5);
        const info = items.length ? await get(`/api/items/prebis-info?${new URLSearchParams({ ids: items.map((i) => i.id).join(","), ...(faction ? { faction } : {}) })}`) : { items: {}, house: null };
        if (!stop.signal.aborted) setGot({ q, items, prices: info.items, house: info.house, failed: false });
      } catch {
        if (!stop.signal.aborted) setGot({ q, items: [], prices: {}, house: null, failed: true });
      }
    }, 300);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [q, faction]);
  const a = q.length >= 2 && got?.q === q ? got : null;

  return (
    <div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setQuery("")}
        placeholder="Check an item's price"
        aria-label="Check an item's auction price"
        autoComplete="off"
        className="w-full rounded border border-neutral-600 bg-neutral-900 px-3 py-2 text-sm text-white placeholder:text-gray-400"
      />
      {q.length >= 2 && (
        <div role="status" className="mt-1 rounded border border-neutral-700 bg-neutral-900/85 px-3 py-1 text-sm">
          {!a ? <p className="py-1.5 text-gray-400">Looking it up...</p> : a.failed ? <p className="py-1.5 text-gray-300">The price check didn&apos;t answer. Try again in a moment.</p> : !a.items.length ? <p className="py-1.5 text-gray-300">No item called that.</p> : (
            <ul className="divide-y divide-neutral-800">
              {a.items.map((i) => {
                const ah = a.prices[i.id]?.ah;
                return (
                  <li key={i.id} className="flex items-center gap-2 py-1.5">
                    <ItemIcon src={iconUrlForFileId(i.icon) ?? (i.icon_name ? wowIconUrl(i.icon_name) : null)} size={22} />
                    <Link href={`/auction/item/${i.id}`} className="min-w-0 flex-1 truncate hover:underline" title={i.name} style={{ color: i.quality_color ? `#${i.quality_color}` : "#fff" }}>{i.name}</Link>
                    <span className="shrink-0 text-right">
                      {!a.house ? <span className="text-xs text-gray-400">No prices right now</span> : ah && ah.price > 0 ? <><Money c={ah.price} /><span className="block text-xs text-gray-400">{ah.listed.toLocaleString("en-US")} listed</span></> : ah && ah.sold > 0 ? <><Money c={ah.sold} /><span className="block text-xs text-gray-400">last sold, none listed</span></> : <span className="text-xs text-gray-400">Not on the auction house</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
