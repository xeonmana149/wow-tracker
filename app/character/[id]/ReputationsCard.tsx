// Reputation standings (2026-11-05, addon 1.9.2+), grouped the way the
// in-game Reputation pane groups them. Since 2026-12-03 the Forever armory's
// reputation tab fills in too (lib/armory.ts): it gives factions the addon
// left under "Other" their proper group, adds any the addon didn't send,
// and where both have a faction the further-along standing wins.

import type { ArmoryReputation } from "../../../lib/armory";

export type ReputationRow = {
  name: string;
  header: string | null;
  standing: number;
  standing_label: string | null;
  value: number;
  max: number;
};

const STANDING_LABELS = ["", "Hated", "Hostile", "Unfriendly", "Neutral", "Friendly", "Honored", "Revered", "Exalted"];

// Bar colours follow the game's standing colours
const STANDING_COLORS = [
  "",
  "bg-red-700",
  "bg-red-600",
  "bg-orange-600",
  "bg-yellow-500",
  "bg-green-600",
  "bg-green-500",
  "bg-emerald-400",
  "bg-cyan-400",
];

function mergeArmory(rows: ReputationRow[], armory: ArmoryReputation[]): { rows: ReputationRow[]; order: string[]; added: number } {
  const byName = new Map(rows.map((r) => [r.name.toLowerCase(), { ...r }]));
  let added = 0;
  for (const a of armory) {
    const key = a.name.toLowerCase();
    const mine = byName.get(key);
    if (!mine) {
      byName.set(key, { name: a.name, header: a.group, standing: a.standing, standing_label: a.label || null, value: a.value, max: a.max });
      added++;
      continue;
    }
    if (!mine.header || mine.header === "Other") mine.header = a.group;
    // Whichever source is further along (the armory updates on logout, the
    // addon on sync - either can be the newer one)
    if (a.standing > mine.standing || (a.standing === mine.standing && a.value > mine.value)) {
      Object.assign(mine, { standing: a.standing, standing_label: a.label || mine.standing_label, value: a.value, max: a.max });
    }
  }
  const order = [...new Set(armory.map((a) => a.group))];
  return { rows: [...byName.values()], order, added };
}

export default function ReputationsCard({
  reputations: addonRows,
  armory,
}: {
  reputations: ReputationRow[];
  armory?: ArmoryReputation[] | null;
}) {
  const merged = armory?.length ? mergeArmory(addonRows, armory) : { rows: addonRows, order: [] as string[], added: 0 };
  const reputations = merged.rows;
  if (reputations.length === 0) {
    return (
      <section className="rounded bg-neutral-800 p-4">
        <h2 className="font-bold">Reputation</h2>
        <p className="mt-2 text-sm text-gray-400">
          No reputations yet - sync with addon 1.9.2 or newer.
        </p>
      </section>
    );
  }

  // The armory's groups first, in its order; "Other" last
  const groups = new Map<string, ReputationRow[]>();
  for (const g of merged.order) if (g !== "Other") groups.set(g, []);
  for (const rep of reputations) {
    const key = rep.header ?? "Other";
    const list = groups.get(key) ?? [];
    list.push(rep);
    groups.set(key, list);
  }

  return (
    <section className="rounded bg-neutral-800 p-4">
      <h2 className="font-bold">Reputation</h2>
      <div className="mt-2 gap-x-8 md:columns-2 xl:columns-3 [&>div]:mb-3">
        {[...groups.entries()]
          .filter(([, reps]) => reps.length > 0)
          .sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other"))
          .map(([header, reps]) => (
          <div key={header}>
            <h3 className="text-xs uppercase tracking-wide text-gray-400">{header}</h3>
            <ul className="mt-1 flex flex-col gap-1.5">
              {reps
                .slice()
                .sort((a, b) => b.standing - a.standing || b.value - a.value)
                .map((rep) => {
                  const label = rep.standing_label ?? STANDING_LABELS[rep.standing] ?? `Standing ${rep.standing}`;
                  const pct = rep.max > 0 ? Math.min(100, (rep.value / rep.max) * 100) : 100;
                  return (
                    <li key={rep.name} className="text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="truncate text-white">{rep.name}</span>
                        <span className="shrink-0 text-gray-400">
                          {label}
                          {rep.max > 0 && ` ${rep.value.toLocaleString()}/${rep.max.toLocaleString()}`}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-neutral-900">
                        <div
                          className={`h-full ${STANDING_COLORS[rep.standing] ?? "bg-gray-500"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
      {armory?.length ? (
        <p className="mt-3 text-xs text-gray-500">
          Grouped like the Forever armory{merged.added > 0 ? `, which added ${merged.added} the addon hadn't sent` : ""}.
        </p>
      ) : null}
    </section>
  );
}
