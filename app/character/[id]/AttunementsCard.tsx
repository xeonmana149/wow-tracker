import Link from "next/link";
import { cleanAttune, NO_ATTUNEMENT, onyxia, ONYXIA } from "../../../lib/attunements";

// Which raids the character can get into (2026-12-24, "have tracker track
// attunements too for raids?"). From characters.pvp.attune, see lib/attunements.ts.
export default function AttunementsCard({ name, faction, raw }: { name: string; faction: string | null; raw: unknown }) {
  const data = cleanAttune(raw);
  const a = data && onyxia(data, faction);
  return (
    <section className="rounded bg-neutral-800 p-4">
      <h2 className="font-bold">Raid attunements</h2>
      <div className="mt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="font-semibold">{ONYXIA}</h3>
          <span className={`text-sm font-semibold ${!a ? "text-gray-400" : a.attuned ? "text-green-300" : a.started ? "text-amber-300" : "text-gray-300"}`}>
            {!a ? "Not known yet" : a.attuned ? "✓ Attuned" : a.started ? `${a.done} of ${a.steps.length} steps done` : "Not started"}
          </span>
        </div>
        {!a && <p className="mt-1 text-sm text-gray-400">This fills in once {name} logs in with tracker addon 1.9.34 or newer, then syncs.</p>}
        {a?.attuned && a.amulet !== "bags" && (
          <p className="mt-1 text-sm text-amber-300">{a.amulet === "bank" ? "The Drakefire Amulet is in the bank. It has to be in your bags to get in." : "The quests are done, but the Drakefire Amulet wasn't in their bags or bank. It's needed to get in."}</p>
        )}
        {a && !a.attuned && (
          <>
            <div role="progressbar" aria-label={`${ONYXIA} attunement`} aria-valuemin={0} aria-valuemax={a.steps.length} aria-valuenow={a.done} className="mt-2 h-2 overflow-hidden rounded bg-neutral-700">
              <div className="h-full bg-amber-500" style={{ width: `${(a.done / a.steps.length) * 100}%` }} />
            </div>
            {a.next && (
              <div className="mt-2 text-sm">
                <p><span className="text-gray-400">{a.next.handIn ? "Ready to hand in" : a.next.state === "active" ? "Working on" : a.started ? "Next" : "Starts with"}:</span> <Link href={`/encyclopedia/quest/${a.next.ids[0]}`} className="font-semibold text-amber-300 hover:underline">{a.next.name}</Link></p>
                <p className="text-gray-300">{a.next.handIn ?? a.next.todo}</p>
                {a.next.left.length > 0 && <ul className="list-disc pl-5 text-gray-400">{a.next.left.map((l, i) => <li key={i}>{l}</li>)}</ul>}
              </div>
            )}
          </>
        )}
        {a && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-amber-200">All {a.steps.length} steps</summary>
            <ol className="mt-2 space-y-1">
              {a.steps.map((s, i) => (
                <li key={s.ids[0]} className={s.state === "done" ? "text-gray-400" : "text-gray-200"}>
                  <span aria-hidden className={`inline-block w-5 ${s.state === "done" ? "text-green-400" : "text-gray-500"}`}>{s.state === "done" ? "✓" : i + 1}</span>
                  <Link href={`/encyclopedia/quest/${s.ids[0]}`} className="hover:underline">{s.name}</Link>
                  <span className="sr-only">{s.state === "done" ? " (done)" : ""}</span>
                  {s.state === "active" && <span className="text-amber-300"> {s.ids.length > 1 ? `(${s.got} of ${s.ids.length})` : s.handIn ? "(ready to hand in)" : "(in the quest log)"}</span>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <p className="mt-3 border-t border-neutral-700 pt-2 text-sm text-gray-400">{NO_ATTUNEMENT.join(" and ")}: no attunement needed, according to player guides.</p>
    </section>
  );
}
