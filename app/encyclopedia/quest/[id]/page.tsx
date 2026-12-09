import { notFound } from "next/navigation";
import { encyclopedia, placeText } from "../../../../lib/encyclopedia";
import { EncHeader, Ext, Facts, Note, RefLink, RefList, Section, SOURCES_NOTE, wowhead } from "../../ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().quests.get(Number(id))?.name ?? "Quest"} · Encyclopedia` };
}

export default async function QuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = encyclopedia().quests.get(Number(id));
  if (!q) notFound();
  const choices = q.rewards.filter((r) => r.choice);
  const always = q.rewards.filter((r) => !r.choice);
  const npcOrText = (refs: typeof q.starters, text: string | null) =>
    refs.length ? (
      <span>
        {refs.map((r, i) => (
          <span key={r.id}>
            {i > 0 && ", "}
            <RefLink r={r} />
          </span>
        ))}
      </span>
    ) : (
      text
    );
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={q.name} active="/encyclopedia/quests" sub={[q.level && `Level ${q.level}`, q.dungeon?.name ?? q.zone, q.side].filter(Boolean).join(" · ")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Details">
          <Facts
            rows={[
              ["Requires level", q.required],
              ["Starts", npcOrText(q.starters, q.starts)],
              ["Ends", npcOrText(q.finishers, q.turnin)],
              ["Start location", placeText(q.location, q.zone)],
              ["Dungeon", q.dungeon && <RefLink r={q.dungeon} />],
              ["Classes", q.classes.length ? q.classes.join(", ") : null],
              ["Repeatable", q.repeatable ? "Yes" : null],
              ["Experience", q.xp ? q.xp.toLocaleString() : null],
              ["Reputation", q.reputation.length ? q.reputation.map((r) => `${r.amount > 0 ? "+" : ""}${r.amount} ${r.name}`).join(", ") : null],
              ["Data", q.provider],
              ["Wowhead", <Ext key="w" href={q.url ?? wowhead("quest", q.id)}>Quest {q.id}</Ext>],
            ]}
          />
          {q.objective && <p className="mt-3 text-sm text-gray-300">{q.objective}</p>}
        </Section>
        <Section title="Rewards" count={q.rewards.length}>
          {!q.rewards.length && <p className="text-sm text-gray-500">No item rewards recorded.</p>}
          {always.length > 0 && (
            <>
              <div className="text-xs uppercase text-gray-500">You receive</div>
              <ul className="mb-3 mt-1 flex flex-col gap-1 text-sm">
                {always.map((r) => (
                  <li key={r.item.id}>
                    <RefLink r={r.item} />
                    {r.count > 1 && <span className="ml-1 text-gray-400">×{r.count}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {choices.length > 0 && (
            <>
              <div className="text-xs uppercase text-gray-500">Choose one</div>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {choices.map((r) => (
                  <li key={r.item.id}>
                    <RefLink r={r.item} />
                    {r.count > 1 && <span className="ml-1 text-gray-400">×{r.count}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
        {q.objectives.length > 0 && (
          <Section title="Objectives">
            <ul className="flex flex-col gap-1 text-sm">
              {q.objectives.map((o, i) => (
                <li key={i} className="text-gray-200">
                  {o.count > 1 ? `${o.count} × ` : ""}
                  {o.name}
                  {o.type && <span className="ml-2 text-xs text-gray-500">{o.type}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {(q.previous.length > 0 || q.next.length > 0) && (
          <Section title="Quest chain">
            {q.previous.length > 0 && (
              <>
                <div className="text-xs uppercase text-gray-500">Comes after</div>
                <RefList refs={q.previous} />
              </>
            )}
            {q.next.length > 0 && (
              <>
                <div className="mt-3 text-xs uppercase text-gray-500">Leads to</div>
                <RefList refs={q.next} />
              </>
            )}
          </Section>
        )}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
