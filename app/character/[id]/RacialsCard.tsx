import type { Racial } from "../../../lib/gameData";
import { RACE_ICONS } from "../../../lib/icons";
import { loadRacials } from "../../../lib/server-data";
import GameIcon from "../../GameIcon";

// Racials come from the current client data (lib/gameData.ts), refreshed
// daily (see lib/server-data.ts) - not a hand-kept list.
//
// 2026-12-03 ("make all this text like a tooltip ... not just a wall of
// text"): each racial is one short row - icon, name, cooldown - and the
// full text shows in a game-style tooltip on hover (or focus, for keyboard
// and tap).

// "5 yd range, Instant, 2 min cooldown. When activated, ..." -> the spell
// facts at the front, and the description after them
function splitDescription(text: string): { facts: string[]; body: string } {
  const m = /^([^.]*?)\.\s+([\s\S]*)$/.exec(text);
  if (m) {
    const facts = m[1].split(/,\s*/).map((f) => f.trim()).filter(Boolean);
    if (facts.length && facts.every((f) => /yd range|instant|cast|cooldown|channeled|melee range/i.test(f))) {
      return { facts, body: m[2] };
    }
  }
  return { facts: [], body: text };
}

function RacialRow({ r }: { r: Racial }) {
  const { facts, body } = splitDescription(r.description ?? "");
  const cooldown = facts.find((f) => /cooldown/i.test(f));
  const summary = r.kind === "Passive" ? "Passive" : cooldown ? cooldown.replace(/ cooldown/i, " cd") : "Active";
  return (
    <li className="group relative">
      <div
        tabIndex={0}
        className="flex cursor-help items-center gap-2.5 rounded bg-neutral-900 px-2 py-1.5 text-sm outline-none hover:bg-neutral-700/60 focus:bg-neutral-700/60"
      >
        <GameIcon name={r.icon} label={r.name} size={30} />
        <div className="min-w-0">
          <div className="truncate font-bold leading-tight">{r.name}</div>
          <div className="text-xs leading-tight text-gray-400">{summary}</div>
        </div>
      </div>
      <div
        role="tooltip"
        className="invisible absolute bottom-full left-0 z-50 mb-2 w-72 max-w-[80vw] rounded-md p-3 text-left text-sm opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
        style={{ background: "linear-gradient(180deg, #0c0c14, #000005)", border: "1px solid #c8aa6e" }}
      >
        <div className="font-semibold text-white">{r.name}</div>
        <div className="text-xs text-gray-400">{r.kind === "Passive" ? "Passive" : "Racial"}</div>
        {facts.length > 0 && (
          <div className="mt-1 flex flex-wrap justify-between gap-x-4 text-white">
            {facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
        )}
        <p className="mt-1.5 leading-snug" style={{ color: "#ffd100" }}>
          {body}
        </p>
      </div>
    </li>
  );
}

function RacialList({ title, items }: { title: string; items: Racial[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm text-gray-400">{title}</h3>
      <ul className="mt-1 flex flex-col gap-1.5">
        {items.map((r) => (
          <RacialRow key={r.name} r={r} />
        ))}
      </ul>
    </div>
  );
}

export default async function RacialsCard({ race }: { race: string }) {
  const { races } = await loadRacials();
  const entry = races[race];
  if (!entry || entry.abilities.length === 0) return null;

  const raceIcon = entry.icon ?? RACE_ICONS[race];

  return (
    <section className="mt-4 max-w-2xl rounded bg-neutral-800 p-4">
      <div className="flex items-center gap-3">
        <GameIcon name={raceIcon} label={race} size={44} round />
        <h2 className="font-bold">{race} Racials</h2>
      </div>
      <p className="mt-1 text-xs text-gray-500">Hover one for what it does.</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <RacialList title="Actives" items={entry.abilities.filter((r) => r.kind === "Active")} />
        <RacialList title="Passives" items={entry.abilities.filter((r) => r.kind === "Passive")} />
      </div>
    </section>
  );
}
