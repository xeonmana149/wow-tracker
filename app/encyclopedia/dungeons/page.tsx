import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Dungeons · Encyclopedia" };

export default function DungeonsPage() {
  const E = encyclopedia();
  const list = [...E.dungeons.values()].sort((a, b) => (parseInt(a.level ?? "0") || 0) - (parseInt(b.level ?? "0") || 0) || a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Dungeons" active="/encyclopedia/dungeons" sub={`${list.length} dungeons and raids`} />
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">Dungeon</th>
            <th className="p-2">Level</th>
            <th className="p-2">Where</th>
            <th className="p-2 text-right">Bosses</th>
            <th className="hidden p-2 text-right md:table-cell">Quests</th>
          </tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <tr key={d.key} className="border-t border-neutral-800">
              <td className="p-2">
                <RefLink r={{ kind: "dungeon", id: d.key, name: d.name }} />
              </td>
              <td className="p-2 tabular-nums text-gray-400">{d.level ?? ""}</td>
              <td className="p-2 text-gray-400">{[d.zone, d.side].filter(Boolean).join(" · ")}</td>
              <td className="p-2 text-right tabular-nums text-gray-400">{d.bosses.length}</td>
              <td className="hidden p-2 text-right tabular-nums text-gray-400 md:table-cell">{d.quests.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
