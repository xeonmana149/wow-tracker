import { encyclopedia, placeText } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Library Books · Encyclopedia" };

export default function BooksPage() {
  const E = encyclopedia();
  const books = [...E.books].sort((a, b) => (a.zone ?? "").localeCompare(b.zone ?? "") || a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Library Books" active="/encyclopedia/books" sub={`${books.length} books. Hand them in to a librarian to earn the rewards below.`} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title="Books" count={books.length}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-400">
                <th className="py-1 pr-2">Book</th>
                <th className="py-1 pr-2">Where</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.id} className="border-t border-neutral-700/50 align-top">
                  <td className="py-1 pr-2">
                    <RefLink r={{ kind: "book", id: b.id, name: b.name }} />
                  </td>
                  <td className="py-1 text-xs text-gray-400">
                    {placeText(b.location, b.zone) ?? b.zone}
                    {b.subzone && <span className="text-gray-500"> · {b.subzone}</span>}
                    {b.note && <div className="text-gray-500">{b.note}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <Section title="Rewards">
          {E.bookTiers.map((t) => (
            <div key={t.quest} className="mb-3">
              <div className="text-sm">
                {t.questID && E.quests.has(t.questID) ? <RefLink r={{ kind: "quest", id: String(t.questID), name: t.quest }} /> : <span className="font-semibold">{t.quest}</span>}
                <span className="ml-2 text-xs text-gray-500">{t.books}</span>
              </div>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {t.items.map((x) => (
                  <li key={x.item.id}>
                    <RefLink r={x.item} />
                    {x.note && <div className="text-xs text-gray-500">{x.note}</div>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
