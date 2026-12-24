import { notFound } from "next/navigation";
import { encyclopedia, QUALITY_CLASS } from "../../../../lib/encyclopedia";
import { EncHeader, Ext, Facts, Note, RefLink, RefList, Section, SOURCES_NOTE, wowhead } from "../../ui";
import SourceMark from "../../../SourceMark";

const QUALITIES = ["Poor", "Common", "Uncommon", "Rare", "Epic", "Legendary", "Artifact"];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().items.get(Number(id))?.name ?? "Item"} · Encyclopedia` };
}

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const it = encyclopedia().items.get(Number(id));
  if (!it) notFound();
  const byType = new Map<string, typeof it.sources>();
  for (const s of it.sources) byType.set(s.type, [...(byType.get(s.type) ?? []), s]);
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader
        title={it.name}
        active="/encyclopedia/items"
        sub={<span className={QUALITY_CLASS[it.quality ?? 1]}>{[it.quality != null ? QUALITIES[it.quality] : null, it.slot, it.subclass !== it.slot ? it.subclass : null].filter(Boolean).join(" · ")}</span>}
      />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Section title="Details">
          <Facts
            rows={[
              ["Item level", it.itemLevel],
              ["Requires level", it.requiredLevel],
              ["Type", [it.itemClass, it.subclass].filter(Boolean).join(" · ")],
              ["Binding", it.binding],
              ["Stats", it.stats.length ? it.stats.join(", ") : null],
              ["Where from", it.summary],
              ["Availability", it.unavailable && <span className="text-red-300">{it.unavailable}</span>],
              ["Part of", it.sets.length ? it.sets.map((s) => <RefLink key={s.id} r={s} />) : null],
              ["Data", [it.provider, it.verifiedAt && `checked ${it.verifiedAt}`].filter(Boolean).join(", ")],
              ["Wowhead", <Ext key="w" href={it.url ?? wowhead("item", it.id)}>Item {it.id}</Ext>],
            ]}
          />
        </Section>
        <Section title="Sources" count={it.sources.length}>
          {!it.sources.length && <p className="text-sm text-gray-500">No source recorded.</p>}
          <div className="flex flex-col gap-3">
            {[...byType].map(([type, list]) => (
              <div key={type}>
                <div className="text-xs uppercase text-gray-500">{type}</div>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {list.slice(0, 150).map((s, i) => (
                    <li key={i}>
                      {s.ref ? <RefLink r={s.ref} /> : <span className="text-gray-300">{s.note}</span>}
                      {s.ref?.sub && <span className="ml-2 text-xs text-gray-500">{s.ref.sub}</span>}
                      {s.chance != null && <span className="ml-2 text-xs tabular-nums text-gray-400">{s.chance}%</span>}
                      {s.standing && <span className="ml-2 text-xs text-gray-400">{s.standing}</span>}
                      {s.cost && <span className="ml-2 text-xs text-gray-400">{s.cost}</span>}
                      {s.classic && <span className="ml-2"><SourceMark k="classic" /></span>}
                      {s.ref && s.note && !s.classic && <span className="ml-2 text-xs text-gray-500">{s.note}</span>}
                    </li>
                  ))}
                  {list.length > 150 && <li className="text-xs text-gray-500">and {list.length - 150} more</li>}
                </ul>
              </div>
            ))}
          </div>
        </Section>
        {it.contains.length > 0 && (
          <Section title="Contains" count={it.contains.length}>
            <RefList refs={it.contains} />
          </Section>
        )}
        {it.reagentFor.length > 0 && (
          <Section title="Used to make" count={it.reagentFor.length}>
            <RefList refs={it.reagentFor} />
          </Section>
        )}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
