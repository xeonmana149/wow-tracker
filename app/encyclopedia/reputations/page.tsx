import { encyclopedia } from "../../../lib/encyclopedia";
import { encPeople, REP_FILTERS, repView, STANDINGS } from "../../../lib/encyclopediaWho";
import { EncHeader, Note, SOURCES_NOTE } from "../ui";
import { query, WhoFields } from "../who";
import Link from "next/link";

export const metadata = { title: "Reputations · Encyclopedia" };

const STATUS_TEXT: Record<number, string> = { 0: "Not available in Forever", 2: "Source not confirmed" };

export default async function ReputationsPage({ searchParams }: { searchParams: Promise<{ who?: string; show?: string }> }) {
  const { who: whoId, show = "" } = await searchParams;
  const people = await encPeople();
  const who = people.find((x) => x.id === whoId) ?? null;
  const all = [...encyclopedia().factions.values()].sort((a, b) => a.name.localeCompare(b.name));
  const views = new Map(who ? all.map((f) => [f.id, repView(f, who, people)]) : []);
  const list = all.filter((f) => {
    const v = views.get(f.id);
    return !v || (show === "buy" ? v.open > 0 : show === "locked" ? v.locked > 0 && f.status !== 0 : show === "friend" ? !!v.ahead : true);
  });
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Reputations" active="/encyclopedia/reputations" sub={`${list.length} ${list.length === 1 ? "faction" : "factions"}`} who={who?.id} />
      <form className="mb-3 flex flex-wrap gap-2">
        <WhoFields people={people} who={who} show={show} filters={REP_FILTERS} />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      {show && !who && <p className="mb-3 text-sm text-amber-300">Pick a character to use that filter.</p>}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">Faction</th>
            {who && <th className="p-2">{who.name}</th>}
            <th className="p-2 text-right">Rewards</th>
            <th className="hidden p-2 md:table-cell">Quartermasters</th>
          </tr>
        </thead>
        <tbody>
          {list.map((f) => (
            <tr key={f.id} className="border-t border-neutral-800">
              <td className="p-2">
                <Link href={`/encyclopedia/faction/${encodeURIComponent(f.id)}${query({ who: who?.id })}`} className="text-amber-200 hover:underline">{f.name}</Link>
                {f.status != null && STATUS_TEXT[f.status] && <span className="ml-2 text-xs text-gray-500">{STATUS_TEXT[f.status]}</span>}
              </td>
              {who && <Mine v={views.get(f.id)!} />}
              <td className="p-2 text-right tabular-nums text-gray-400">{who && f.rewards.length ? `${views.get(f.id)!.open} of ${f.rewards.length}` : f.rewards.length}</td>
              <td className="hidden p-2 text-xs text-gray-400 md:table-cell">{f.vendors.map((v) => v.npc.name).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {who && <Note>Standings are from {who.name}&apos;s last sync. Rewards count the ones that standing unlocks; some also need a level, a class or tokens.</Note>}
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}

function Mine({ v }: { v: ReturnType<typeof repView> }) {
  return (
    <td className="p-2 text-xs">
      <div className={v.mine ? "text-gray-200" : "text-gray-500"}>{v.mine ? `${STANDINGS[v.mine.standing - 1]}${v.mine.max > 0 ? ` ${v.mine.value.toLocaleString()} / ${v.mine.max.toLocaleString()}` : ""}` : "Not met yet"}</div>
      {v.next && <div className="text-gray-400">{v.next.standing} unlocks {v.next.rewards} more</div>}
      {v.ahead && <div className="text-gray-500">{v.ahead.who} is at {STANDINGS[v.ahead.standing - 1]}</div>}
    </td>
  );
}
