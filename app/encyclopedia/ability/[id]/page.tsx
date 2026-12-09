import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Hunter pets` };
}

export default async function AbilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = encyclopedia().abilities.get(decodeURIComponent(id));
  if (!a) notFound();
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={a.name} active="/encyclopedia/pets" sub={["Pet ability", a.source === "trainer" ? "from pet trainers" : "learned from beasts"].join(" · ")} />
      {a.effect && <p className="mb-3 text-sm text-gray-300">{a.effect}</p>}
      <p className="mb-3 text-xs text-gray-400">
        Families:{" "}
        {a.families.map((f, i) => (
          <span key={f}>
            {i > 0 && ", "}
            {f === "All families" ? f : <RefLink r={{ kind: "family", id: f, name: f }} />}
          </span>
        ))}
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {a.ranks.map((r) => (
          <Section key={r.rank} title={`Rank ${r.rank}`}>
            <p className="text-sm text-gray-300">{r.desc}</p>
            <p className="mt-1 text-xs text-gray-500">{[r.level && `Pet level ${r.level}`, r.tp != null && `${r.tp} training points`].filter(Boolean).join(" · ")}</p>
            {r.learnFrom.length > 0 && (
              <>
                <div className="mt-2 text-xs uppercase text-gray-500">Learn from</div>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {r.learnFrom.map((b) => (
                    <li key={b.id}>
                      <RefLink r={b} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>
        ))}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
