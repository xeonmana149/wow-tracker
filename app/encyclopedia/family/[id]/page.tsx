import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { EncHeader, Facts, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Hunter pets` };
}

export default async function FamilyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const E = encyclopedia();
  const f = E.families.get(decodeURIComponent(id));
  if (!f) notFound();
  const mods = Object.entries(f.modifiers).map(([k, v]) => `${k} ×${v}`).join(", ");
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={f.name} active="/encyclopedia/pets" sub={["Hunter pet family", f.role].filter(Boolean).join(" · ")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Details">
          <Facts
            rows={[
              ["Diet", f.diet.join(", ")],
              ["Modifiers", mods],
              ["Note", f.note],
              [
                "Abilities",
                f.abilities.length
                  ? f.abilities.map((a, i) => (
                      <span key={a}>
                        {i > 0 && ", "}
                        <RefLink r={{ kind: "ability", id: a, name: a }} />
                      </span>
                    ))
                  : null,
              ],
              ["From pet trainers", f.trainerAbilities.join(", ")],
            ]}
          />
        </Section>
        <Section title="Where to tame" count={f.tames.length}>
          <table className="w-full text-sm">
            <tbody>
              {f.tames.map((t) => {
                const n = E.npcs.get(Number(t.id));
                return (
                  <tr key={t.id} className="border-t border-neutral-700/50">
                    <td className="py-1 pr-2">
                      <RefLink r={t} />
                      {n?.tame?.rare && <span className="ml-2 text-xs text-amber-300">Rare</span>}
                    </td>
                    <td className="py-1 pr-2 tabular-nums text-xs text-gray-400">{n?.tame?.level ?? n?.level ?? ""}</td>
                    <td className="py-1 text-xs text-gray-500">{n?.zone ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
