import Link from "next/link";
import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Professions · Encyclopedia" };

export default async function ProfessionsPage({ searchParams }: { searchParams: Promise<{ p?: string; q?: string; cat?: string }> }) {
  const { p, q = "", cat = "" } = await searchParams;
  const E = encyclopedia();
  const professions = [...E.recipesByProfession.keys()].sort();
  const profession = p && E.recipesByProfession.has(p) ? p : professions[0];
  const recipes = E.recipesByProfession.get(profession) ?? [];
  const cats = [...new Set(recipes.map((r) => r.category).filter((c): c is string => !!c))].sort();
  const needle = q.trim().toLowerCase();
  const list = recipes.filter((r) => (!needle || r.name.toLowerCase().includes(needle)) && (!cat || r.category === cat));
  const field = "rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Professions" active="/encyclopedia/professions" sub={`${profession}: ${list.length} recipes`} />
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {professions.map((name) => (
          <Link key={name} href={`/encyclopedia/professions?p=${encodeURIComponent(name)}`} className={`rounded px-2 py-1 ${name === profession ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}>
            {name}
          </Link>
        ))}
      </div>
      <form className="mb-3 flex flex-wrap gap-2">
        <input type="hidden" name="p" value={profession} />
        <input name="q" defaultValue={q} placeholder="Recipe name…" className={field} />
        <select name="cat" defaultValue={cat} className={field}>
          <option value="">Any category</option>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2 text-right">Skill</th>
            <th className="p-2">Recipe</th>
            <th className="hidden p-2 md:table-cell">Reagents</th>
            <th className="p-2">Learned from</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className="border-t border-neutral-800 align-top">
              <td className="p-2 text-right tabular-nums text-gray-400">{r.skill ?? ""}</td>
              <td className="p-2">
                <RefLink r={{ kind: "recipe", id: r.id, name: r.name }} />
                {r.category && <span className="ml-2 text-xs text-gray-500">{r.category}</span>}
              </td>
              <td className="hidden p-2 text-xs md:table-cell">
                {r.reagents.map((g, i) => (
                  <span key={g.item.id}>
                    {i > 0 && ", "}
                    {g.count > 1 && <span className="text-gray-400">{g.count}× </span>}
                    <RefLink r={g.item} />
                  </span>
                ))}
              </td>
              <td className="p-2 text-xs">
                {r.plan ? <RefLink r={r.plan} /> : <span className="text-gray-400">Trainer</span>}
                {r.favorCost != null && <span className="ml-2 text-gray-400">{r.favorCost} Favor</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
