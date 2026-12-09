import { search } from "../../../lib/encyclopedia";
import { EncHeader, kindLabel, RefLink } from "../ui";

export const metadata = { title: "Encyclopedia search" };

export default async function EncyclopediaSearch({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const results = search(q, 150);
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Search" query={q} sub={q.trim().length < 2 ? "Type at least 2 letters." : `${results.length}${results.length === 150 ? "+" : ""} results for “${q}”`} />
      {results.length > 0 && (
        <table className="w-full text-sm">
          <tbody>
            {results.map((r) => (
              <tr key={`${r.kind}:${r.id}`} className="border-t border-neutral-800">
                <td className="p-2">
                  <RefLink r={r} />
                </td>
                <td className="p-2 text-xs text-gray-400">{kindLabel(r.kind)}</td>
                <td className="p-2 text-xs text-gray-500">{r.sub}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
