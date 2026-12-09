import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().sets.get(decodeURIComponent(id))?.name ?? "Gear set"} · Encyclopedia` };
}

export default async function SetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const E = encyclopedia();
  const s = E.sets.get(decodeURIComponent(id));
  if (!s) notFound();
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={s.name} active="/encyclopedia/armory" sub={[s.armor, s.section].filter(Boolean).join(" · ")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Pieces" count={s.pieces.length}>
          <table className="w-full text-sm">
            <tbody>
              {s.pieces.map((p) => {
                const it = E.items.get(Number(p.item.id));
                return (
                  <tr key={p.item.id} className="border-t border-neutral-700/50">
                    <td className="py-1 pr-2 text-gray-500">{p.slot}</td>
                    <td className="py-1">
                      <RefLink r={p.item} />
                    </td>
                    <td className="py-1 text-xs text-gray-500">{it?.summary ?? [...new Set(it?.sources.filter((x) => x.type !== "Set").map((x) => x.ref?.name ?? x.type))].slice(0, 2).join(", ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
        <Section title="Set bonuses">
          {!s.bonuses.length && <p className="text-sm text-gray-500">None recorded.</p>}
          <ul className="flex flex-col gap-1 text-sm">
            {s.bonuses.map((b) => (
              <li key={b.pieces}>
                <span className="text-amber-200">({b.pieces})</span> <span className="text-green-300">{b.text}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
