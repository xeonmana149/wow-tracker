import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Hunter pets · Encyclopedia" };

export default function PetsPage() {
  const E = encyclopedia();
  const families = [...E.families.values()].sort((a, b) => a.name.localeCompare(b.name));
  const abilities = [...E.abilities.values()].sort((a, b) => a.name.localeCompare(b.name));
  const rares = [...E.npcs.values()].filter((n) => n.tame?.rare).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Hunter pets" active="/encyclopedia/pets" sub={`${families.length} families, ${abilities.length} abilities, ${rares.length} rare tames`} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Families" count={families.length}>
          <table className="w-full text-sm">
            <tbody>
              {families.map((f) => (
                <tr key={f.name} className="border-t border-neutral-700/50">
                  <td className="py-1 pr-2">
                    <RefLink r={{ kind: "family", id: f.name, name: f.name }} />
                  </td>
                  <td className="py-1 pr-2 text-xs text-gray-400">{f.role}</td>
                  <td className="py-1 text-xs text-gray-500">{f.abilities.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="Abilities" count={abilities.length}>
          <table className="w-full text-sm">
            <tbody>
              {abilities.map((a) => (
                <tr key={a.name} className="border-t border-neutral-700/50">
                  <td className="py-1 pr-2">
                    <RefLink r={{ kind: "ability", id: a.name, name: a.name }} />
                  </td>
                  <td className="py-1 pr-2 text-xs text-gray-400">{a.source === "trainer" ? "Pet trainer" : "Learned from beasts"}</td>
                  <td className="py-1 text-xs text-gray-500">{a.ranks.length} ranks</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="Rare tames" count={rares.length}>
          <ul className="flex flex-col gap-1 text-sm">
            {rares.map((n) => (
              <li key={n.id}>
                <RefLink r={{ kind: "npc", id: String(n.id), name: n.name }} />
                <span className="ml-2 text-xs text-gray-500">{[n.tame?.family, n.tame?.level && `level ${n.tame.level}`, n.zone].filter(Boolean).join(" · ")}</span>
                {n.tame?.note && <div className="text-xs text-gray-500">{n.tame.note}</div>}
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
