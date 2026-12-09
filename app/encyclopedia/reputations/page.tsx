import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Reputations · Encyclopedia" };

const STATUS_TEXT: Record<number, string> = { 0: "Not available in Forever", 2: "Source not confirmed" };

export default function ReputationsPage() {
  const list = [...encyclopedia().factions.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Reputations" active="/encyclopedia/reputations" sub={`${list.length} factions`} />
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">Faction</th>
            <th className="p-2 text-right">Rewards</th>
            <th className="p-2">Quartermasters</th>
          </tr>
        </thead>
        <tbody>
          {list.map((f) => (
            <tr key={f.id} className="border-t border-neutral-800">
              <td className="p-2">
                <RefLink r={{ kind: "faction", id: f.id, name: f.name }} />
                {f.status != null && STATUS_TEXT[f.status] && <span className="ml-2 text-xs text-gray-500">{STATUS_TEXT[f.status]}</span>}
              </td>
              <td className="p-2 text-right tabular-nums text-gray-400">{f.rewards.length}</td>
              <td className="p-2 text-xs text-gray-400">{f.vendors.map((v) => v.npc.name).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
