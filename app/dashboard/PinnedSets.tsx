"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { progressOf, type SetsView } from "../../lib/gearSets";
import { loadSets } from "../character/[id]/sets/useSets";
import { Bar } from "../character/[id]/sets/SetPage";
import { Card } from "./Widgets";

// Up to three gear sets pinned from the character's page
export default function PinnedSets({ characterId, name }: { characterId: string; name: string }) {
  const [view, setView] = useState<SetsView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadSets(characterId, true).then((r) => { if (alive) { if ("view" in r) setView(r.view); else setFailed(true); } });
    return () => { alive = false; };
  }, [characterId]);
  const pinned = view?.sets.filter((s) => s.pin).slice(0, 3) ?? [];
  return (
    <Card title="Gear sets" link={{ href: `/character/${characterId}#goals`, text: "All sets" }}>
      {failed ? <p className="text-sm text-gray-400">Couldn&apos;t load gear sets just now.</p> : !view ? <div className="h-16 animate-pulse rounded bg-neutral-800/60" aria-label="Loading" /> : pinned.length ? (
        <ul className="flex flex-col gap-3">
          {pinned.map((s) => {
            const p = progressOf(s, view.have);
            return (
              <li key={s.id}>
                <Link href={`/character/${characterId}?set=${s.id}#goals`} className="text-sm font-semibold hover:underline"><span aria-hidden>{s.icon}</span> {s.name}</Link>
                <div className="mt-1 flex gap-4"><Bar label="Gear" n={p.gear} />{p.enchants[1] > 0 && <Bar label="Enchants" n={p.enchants} />}</div>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-gray-400">{view.sets.length ? "Pin a gear set to see how far along it is here." : `${name} has no gear sets yet. Make one for fishing, farming or anything else.`}</p>}
    </Card>
  );
}
