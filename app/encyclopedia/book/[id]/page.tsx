import { notFound } from "next/navigation";
import { encyclopedia, itemRef, placeText } from "../../../../lib/encyclopedia";
import { EncHeader, Ext, Facts, Note, RefLink, Section, SOURCES_NOTE, wowhead } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().books.find((b) => b.id === decodeURIComponent(id))?.name ?? "Library Book"} · Encyclopedia` };
}

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const E = encyclopedia();
  const b = E.books.find((x) => x.id === decodeURIComponent(id));
  if (!b) notFound();
  const q = b.questId ? E.quests.get(b.questId) : null;
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={b.name} active="/encyclopedia/books" sub={["Library Book", b.zone].filter(Boolean).join(" · ")} />
      <Section title="Where to find it">
        <Facts
          rows={[
            ["Location", placeText(b.location, b.zone) ?? b.zone],
            ["Spot", b.subzone],
            ["Found in", b.container],
            ["Note", b.note],
            ["Item", b.itemId && <RefLink r={itemRef(b.itemId, b.name)} />],
            ["Hand-in quest", q && <RefLink r={{ kind: "quest", id: String(q.id), name: q.name }} />],
            ["Wowhead", b.itemId && <Ext href={wowhead("item", b.itemId)}>Item {b.itemId}</Ext>],
          ]}
        />
      </Section>
      <Note>
        Book rewards are on the <a href="/encyclopedia/books" className="text-amber-300 hover:underline">Library Books</a> page. {SOURCES_NOTE}
      </Note>
    </main>
  );
}
