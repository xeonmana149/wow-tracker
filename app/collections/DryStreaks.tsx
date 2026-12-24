import Link from "next/link";
import { fromWhom, oneIn, type Streak } from "../../lib/dryStreaks";
import { Chance, MarkKey } from "../SourceMark";

const pct = (n: number) => `${n >= 10 ? Math.round(n) : +n.toFixed(1)}%`;

// Items people need that keep not dropping. With one character picked, only theirs.
export default function DryStreaks({ streaks }: { streaks: Streak[] }) {
  // One kill without a drop isn't a streak
  const list = streaks.filter((s) => s.kills > 1).slice(0, 9);
  if (!list.length) return null;
  return (
    <section className="mt-6" aria-label="Dry streaks">
      <h2 className="text-lg font-bold">Dry streaks</h2>
      <p className="mt-1 text-sm text-gray-400">Items your level 60s still need, and how many kills it&apos;s been without a drop.</p>
      <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((s) => (
          <li key={`${s.person.id}-${s.item.id}`} className="rounded-lg border border-neutral-700 bg-neutral-900/80 p-3">
            <Link href={`/auction/item/${s.item.id}`} style={{ color: s.item.color ?? undefined }} className="font-semibold hover:underline">
              {s.item.name}
            </Link>
            <p className="text-xs text-gray-400">
              {s.person.name}
              {s.person.suggested ? ", from a suggested set" : ""}
            </p>
            <p className="mt-2 text-sm">
              <b className="text-amber-300">{s.kills} kills</b> of{" "}
              <Link href={`/collections/${s.key}?who=${s.person.id}`} className="hover:underline" title={s.bosses.join(", ")}>
                {fromWhom(s)}
              </Link>{" "}
              {s.drops ? "since it last dropped" : "and it hasn't dropped"}
            </p>
            <p className="mt-1 text-xs text-gray-400">
              {(s.chance != null || s.classic) && <><Chance text={s.chance != null ? `${pct(s.chance)} a kill` : "Chances"} forever={!s.classic} /> · </>}
              {[
                s.odds == null ? "drop chance unknown" : s.odds > 0.5 ? "not unusual yet" : `${oneIn(s.odds)} would wait this long`,
                s.drops ? `dropped ${s.drops === 1 ? "once" : `${s.drops} times`} before, but not to them` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-500">
        Only kills whose loot was recorded count. A long wait doesn&apos;t make the next kill any luckier.
      </p>
      <MarkKey show={["forever", "classic"]} className="mt-1" />
    </section>
  );
}
