import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { encPeople, foreverBonuses, setView, wanted } from "../../../../lib/encyclopediaWho";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";
import { WhoFields } from "../../who";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().sets.get(decodeURIComponent(id))?.name ?? "Gear set"} · Encyclopedia` };
}

export default async function SetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ who?: string }> }) {
  const { id } = await params;
  const E = encyclopedia();
  const s = E.sets.get(decodeURIComponent(id));
  if (!s) notFound();
  const people = await encPeople();
  const { who: whoId } = await searchParams;
  const who = people.find((x) => x.id === whoId) ?? null;
  const want = who ? (await wanted(who)).pieces : [];
  const view = who ? setView(s, who, want) : null;
  const forever = who ? await foreverBonuses(s, [...who.worn, ...want]) : null;
  const next = who ? s.bonuses.find((b) => b.pieces > view!.worn.length) : null;
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={s.name} active="/encyclopedia/armory" sub={[s.armor, s.section].filter(Boolean).join(" · ")} who={who?.id} />
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <WhoFields people={people} who={who} show="" filters={[]} any="Nobody picked" />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Show</button>
        {who && (
          <span className="text-sm text-gray-300">
            {who.name} is wearing {view!.worn.length} of {s.pieces.length}.{next && !forever ? ` ${next.pieces - view!.worn.length} more for the ${next.pieces}-piece bonus.` : ""}
          </span>
        )}
      </form>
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
                      {view?.worn.includes(p) && <span className="ml-2 text-xs text-green-300">worn</span>}
                      {view?.want.includes(p) && <span className="ml-2 text-xs text-amber-300">wanted</span>}
                    </td>
                    <td className="py-1 text-xs text-gray-500">{it?.summary ?? [...new Set(it?.sources.filter((x) => x.type !== "Set").map((x) => x.ref?.name ?? x.type))].slice(0, 2).join(", ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
        <Section title="Set bonuses">
          {forever && (
            <div className="mb-3 rounded border border-amber-700/60 p-2 text-sm">
              <p className="text-gray-300">{who!.name}&apos;s {forever.via.name} is Forever&apos;s newer version of this set, with these bonuses:</p>
              <ul className="mt-1 text-green-300">{forever.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              <p className="mt-2 text-xs text-gray-500">The older version&apos;s bonuses are below.</p>
            </div>
          )}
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
