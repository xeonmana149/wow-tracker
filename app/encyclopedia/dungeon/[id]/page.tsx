import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, RefList, Section, SOURCES_NOTE } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().dungeons.get(decodeURIComponent(id))?.name ?? "Dungeon"} · Encyclopedia` };
}

export default async function DungeonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = encyclopedia().dungeons.get(decodeURIComponent(id));
  if (!d) notFound();
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={d.name} active="/encyclopedia/dungeons" sub={[d.level && `Level ${d.level}`, d.zone, d.side].filter(Boolean).join(" · ")} />
      {d.description && <p className="mb-3 max-w-3xl text-sm text-gray-300">{d.description}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {d.bosses.map((b) => (
          <Section key={b.name} title={b.name} count={b.loot.length}>
            {b.npc && (
              <div className="mb-2 text-xs">
                <RefLink r={b.npc} /> <span className="text-gray-500">NPC page</span>
              </div>
            )}
            <RefList refs={b.loot} empty="No loot recorded." />
          </Section>
        ))}
        {d.quests.length > 0 && (
          <Section title="Quests" count={d.quests.length}>
            <RefList refs={d.quests} />
          </Section>
        )}
        {d.trash.length > 0 && (
          <Section title="Trash drops" count={d.trash.length}>
            <RefList refs={d.trash} />
          </Section>
        )}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
