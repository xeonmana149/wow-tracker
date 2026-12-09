import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().objects.get(Number(id))?.name ?? "Object"} · Encyclopedia` };
}

export default async function ObjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = encyclopedia().objects.get(Number(id));
  if (!o) notFound();
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={o.name} active="/encyclopedia/items" sub={["Object", o.zone].filter(Boolean).join(" · ")} />
      <Section title="Contains" count={o.items.length}>
        <ul className="flex flex-col gap-1 text-sm">
          {o.items.map((x) => (
            <li key={x.item.id}>
              <RefLink r={x.item} />
              {x.chance != null && <span className="ml-2 text-xs tabular-nums text-gray-400">{x.chance}%</span>}
            </li>
          ))}
        </ul>
      </Section>
      <Note>{SOURCES_NOTE} Object contents are community references; check in game.</Note>
    </main>
  );
}
