import type { Metadata } from "next";
import Link from "next/link";
import { rareDrops } from "../../../lib/rareDrops";
import RareDrops from "../RareDrops";
import WhoPicker from "../WhoPicker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rare Drops · WoW Forever Tracker" };

const PAGE = 60;

export default async function DropsPage({ searchParams }: { searchParams: Promise<{ who?: string; all?: string; page?: string }> }) {
  const [q, drops] = await Promise.all([
    searchParams,
    rareDrops().catch((e) => {
      console.error("rare drops:", e);
      return null;
    }),
  ]);
  if (!drops)
    return (
      <main className="mx-auto max-w-[1500px] p-4 md:p-6">
        <h1 className="text-3xl font-bold">Rare Drops</h1>
        <p className="mt-6 text-red-400">The drops couldn&apos;t load. Try again in a minute.</p>
      </main>
    );
  const people = [...new Map(drops.map((d) => [d.who.id, d.who])).values()].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  const who = people.find((p) => p.id === q.who) ?? null;
  const all = q.all === "1";
  const list = drops.filter((d) => (all || d.rare) && (!who || d.who.id === who.id));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(q.page)) || 1));
  const href = (o: { who?: string | null; all?: boolean; page?: number }) => {
    const p = new URLSearchParams();
    const w = o.who === undefined ? who?.id : o.who;
    if (w) p.set("who", w);
    if (o.all ?? all) p.set("all", "1");
    if ((o.page ?? 1) > 1) p.set("page", String(o.page));
    return `/collections/drops${p.size ? `?${p}` : ""}`;
  };
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <Link href={`/collections${who ? `?who=${who.id}` : ""}`} className="text-sm text-amber-300 hover:underline">Collection Log</Link>
      <h1 className="mt-1 text-3xl font-bold">Rare Drops</h1>
      <p className="mt-3 max-w-3xl text-gray-400">
        Epics, and blue items that drop 1 time in 10 or less or were found out in the world. Older drops may be missing, because only each character&apos;s last 25 were kept.
      </p>
      <WhoPicker people={people} who={who} href={(id) => href({ who: id })} />
      <nav aria-label="Which drops" className="mt-3 flex gap-2">
        <Link href={href({ all: false })} aria-current={!all ? "true" : undefined} className={`tab-btn ${!all ? "tab-btn-active" : ""}`}>Rare only</Link>
        <Link href={href({ all: true })} aria-current={all ? "true" : undefined} className={`tab-btn ${all ? "tab-btn-active" : ""}`}>All blue and better</Link>
      </nav>
      <RareDrops drops={list.slice((page - 1) * PAGE, page * PAGE)} />
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center gap-3 text-sm">
          {page > 1 && <Link href={href({ page: page - 1 })} className="tab-btn">Newer</Link>}
          <span className="text-gray-400">Page {page} of {pages}</span>
          {page < pages && <Link href={href({ page: page + 1 })} className="tab-btn">Older</Link>}
        </nav>
      )}
    </main>
  );
}
