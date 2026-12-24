import Link from "next/link";
import type { RareDrop } from "../../lib/rareDrops";
import { ItemIcon, Money } from "../auction/ui";
import LocalTime from "../LocalTime";
import { Chance, MarkKey } from "../SourceMark";

const DAY = { day: "numeric", month: "short", year: "numeric" } as const;
const oneIn = (chance: number) => `1 in ${Math.max(1, Math.round(100 / chance)).toLocaleString("en-US")}`;

// The rare things people have looted. With `more`, it's the short list.
export default function RareDrops({ drops, more }: { drops: RareDrop[]; more?: string }) {
  if (!drops.length) return more ? null : <p className="mt-6 text-gray-400">No drops recorded here yet.</p>;
  return (
    <section className="mt-6" aria-label="Rare drops">
      {more && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Latest rare drops</h2>
          <Link href={more} className="text-sm text-amber-300 hover:underline">See them all</Link>
        </div>
      )}
      <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {drops.map((d) => (
          <li key={`${d.who.id}-${d.item.name}-${d.at}`} className="flex gap-3 rounded-lg border border-neutral-700 bg-neutral-900/80 p-3">
            <span className="shrink-0"><ItemIcon src={d.item.icon} size={36} /></span>
            <div className="min-w-0">
              {d.item.id ? (
                <Link href={`/auction/item/${d.item.id}`} style={{ color: d.item.color }} className="font-semibold hover:underline">{d.item.name}</Link>
              ) : (
                <b style={{ color: d.item.color }}>{d.item.name}</b>
              )}
              <p className="text-xs text-gray-400">
                {d.who.name} · <LocalTime iso={new Date(d.at * 1000).toISOString()} opts={DAY} />
              </p>
              <p className="mt-1 text-sm">
                {d.from ? `${d.from}${d.place ? ", " : ""}` : ""}
                {d.run ? <Link href={`/runs?run=${d.run}`} className="hover:underline">{d.place}</Link> : d.place ?? (d.from ? "" : "Out in the world")}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                {d.chance !== null && <Chance text={oneIn(d.chance)} forever={!d.classic} />}
                {d.kills !== null && `${d.chance !== null ? " · " : ""}${d.kills === 1 ? "first recorded kill" : `on recorded kill ${d.kills}`}`}
                {d.worth !== null && <>{d.chance !== null || d.kills !== null ? " · " : ""}sells from <Money c={d.worth} /></>}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {drops.some((d) => d.chance !== null) && <MarkKey show={["forever", "classic"]} className="mt-2" />}
    </section>
  );
}
