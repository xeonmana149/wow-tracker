import type { Metadata } from "next";
import Link from "next/link";
import { collectionLog, haveOf, placeItems, progress, type LogPlace } from "../../lib/collectionLog";
import { dryStreaks } from "../../lib/dryStreaks";
import { dungeonHeaderUrl } from "../../lib/foreverDungeons";
import { instanceArtUrl } from "../../lib/instanceArt";
import { MAX_LEVEL } from "../../lib/progress";
import { rareDrops } from "../../lib/rareDrops";
import DryStreaks from "./DryStreaks";
import RareDrops from "./RareDrops";
import WhoPicker from "./WhoPicker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Collection Log · WoW Forever Tracker" };

// Forever's own places aren't in the game's journal; those get Wowhead's guide picture
function art(name: string) {
  const header = dungeonHeaderUrl(name);
  return [`url("${instanceArtUrl(name)}")`, header ? `url("${header}")` : null, "linear-gradient(135deg, #3a2a17, #15110b)"].filter(Boolean).join(", ");
}

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const [{ who: asked }, log, streaks, drops] = await Promise.all([
    searchParams,
    collectionLog().catch((e) => {
      console.error("collections:", e);
      return null;
    }),
    // The log is still worth showing without these
    dryStreaks().catch((e) => {
      console.error("dry streaks:", e);
      return [];
    }),
    rareDrops().catch((e) => {
      console.error("rare drops:", e);
      return [];
    }),
  ]);
  if (!log)
    return (
      <main className="mx-auto max-w-[1500px] p-4 md:p-6">
        <h1 className="text-3xl font-bold">Collection Log</h1>
        <p className="mt-6 text-red-400">The collection log couldn&apos;t load. Try again in a minute.</p>
      </main>
    );
  const all = new Set(log.places.flatMap((p) => placeItems(p).map((i) => i.id)));
  const who = log.people.find((p) => p.id === asked) ?? null;
  const people = log.people.filter((p) => p.id === who?.id || [...haveOf(log, p.name).keys()].some((id) => all.has(id)));
  const q = who ? `?who=${who.id}` : "";

  const rows = log.places.map((p) => ({ p, n: progress(log, p, who) })).filter((r) => r.n.total);
  const groups: [string, (p: LogPlace) => boolean][] = [
    ["Raids", (p) => p.raid],
    ["Level 60 dungeons", (p) => !p.raid && p.top >= MAX_LEVEL],
    ["Levelling dungeons", (p) => !p.raid && p.top < MAX_LEVEL],
  ];
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Collection Log</h1>
      <p className="mt-3 max-w-3xl text-gray-400">
        Every boss drop in each dungeon and raid: what your group has seen, who has it, and how long it&apos;s been since it dropped.
      </p>
      <WhoPicker people={people} who={who} href={(id) => (id ? `/collections?who=${id}` : "/collections")} />
      <RareDrops drops={drops.filter((d) => d.rare && (!who || d.who.id === who.id)).slice(0, 6)} more={`/collections/drops${q}`} />
      <DryStreaks streaks={streaks.filter((s) => !who || s.person.id === who.id)} />
      {groups.map(([title, is]) => {
        const list = rows.filter((r) => is(r.p)).sort((a, b) => b.n.have / b.n.total - a.n.have / a.n.total || b.n.seen / b.n.total - a.n.seen / a.n.total || b.p.top - a.p.top);
        return (
          <section key={title} className="mt-6">
            <h2 className="text-lg font-bold">{title}</h2>
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {list.map(({ p, n }) => (
                <li key={p.key}>
                  <Link href={`/collections/${p.key}${q}`} className="block overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900/80 hover:border-amber-500">
                    <div className="h-20 bg-cover bg-center opacity-80" style={{ backgroundImage: art(p.name) }} />
                    <div className="p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <b className="truncate">{p.name}</b>
                        <span className="shrink-0 text-xs text-gray-400">{p.level}</span>
                      </div>
                      <div className="relative mt-2 h-2 overflow-hidden rounded bg-neutral-800" aria-hidden="true">
                        <i className="absolute inset-y-0 left-0 bg-amber-900" style={{ width: `${(100 * n.seen) / n.total}%` }} />
                        <i className="absolute inset-y-0 left-0 bg-amber-500" style={{ width: `${(100 * n.have) / n.total}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-gray-400">
                        <b className="text-amber-300">{n.have}</b> of {n.total} {who ? "collected" : "collected by someone"} · {n.seen} seen
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
