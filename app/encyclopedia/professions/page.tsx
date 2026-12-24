import ListToggle from "../../ListToggle";
import Link from "next/link";
import { encyclopedia } from "../../../lib/encyclopedia";
import { encPeople, RECIPE_FILTERS, recipeFits, recipeViews, wanted } from "../../../lib/encyclopediaWho";
import { EncHeader, Note, RefLink, SOURCES_NOTE } from "../ui";
import { names, query, WhoFields } from "../who";

export const metadata = { title: "Professions · Encyclopedia" };

export default async function ProfessionsPage({ searchParams }: { searchParams: Promise<{ p?: string; q?: string; cat?: string; who?: string; show?: string }> }) {
  const { p, q = "", cat = "", who: whoId, show = "" } = await searchParams;
  const people = await encPeople();
  const who = people.find((x) => x.id === whoId) ?? null;
  const E = encyclopedia();
  const professions = [...E.recipesByProfession.keys()].sort();
  const profession = p && E.recipesByProfession.has(p) ? p : (professions.filter((x) => who?.skills.has(x)).sort((a, b) => who!.skills.get(b)! - who!.skills.get(a)!)[0] ?? professions[0]);
  const recipes = E.recipesByProfession.get(profession) ?? [];
  const cats = [...new Set(recipes.map((r) => r.category).filter((c): c is string => !!c))].sort();
  const needle = q.trim().toLowerCase();
  const views = await recipeViews(recipes);
  const want = who && show === "needed" ? await wanted(who) : null;
  const list = recipes.filter((r) => {
    if ((needle && !r.name.toLowerCase().includes(needle)) || (cat && r.category !== cat)) return false;
    const v = views.get(r.id)!;
    if (show === "nobody") return v.known.length === 0;
    return !who || recipeFits(r, v, who, show, want?.pieces ?? []);
  });
  const skill = who?.skills.get(profession);
  const field = "rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Professions" active="/encyclopedia/professions" sub={`${profession}: ${list.length} ${list.length === 1 ? "recipe" : "recipes"}`} who={who?.id} />
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {professions.map((name) => (
          <Link key={name} href={`/encyclopedia/professions${query({ p: name, who: who?.id, show })}`} className={`rounded px-2 py-1 ${name === profession ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}>
            {name}
            {who?.skills.has(name) && ` ${who.skills.get(name)}`}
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
        <WhoFields people={people} who={who} show={show} filters={[...RECIPE_FILTERS, ["nobody", "Nobody here knows it"]]} />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      {show && show !== "nobody" && !who && <p className="mb-3 text-sm text-amber-300">Pick a character to use that filter.</p>}
      {who && skill == null && <p className="mb-3 text-sm text-gray-400">{who.name} doesn&apos;t have {profession}.</p>}
      {want && <p className="mb-3 text-sm text-gray-400">{want.suggested ? `${who!.name} has no ${want.label} list of their own, so this uses a guide's.` : want.pieces.length ? `From ${who!.name}'s ${want.label} list, leaving out what's already worn.` : `${who!.name} has no ${want.label} list yet.`} <ListToggle server={want.label === "BiS" ? "bis" : "prebis"} refresh /></p>}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2 text-right">Skill</th>
            <th className="p-2">Recipe</th>
            <th className="hidden p-2 md:table-cell">Reagents</th>
            <th className="p-2">Learned from</th>
            <th className="p-2">Your group</th>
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
              <td className="p-2 text-xs">
                {views.get(r.id)!.known.length > 0 ? (
                  <span className="text-green-300">{names(views.get(r.id)!.known.map((k) => k.character))}</span>
                ) : views.get(r.id)!.able.length > 0 ? (
                  <span className="text-gray-400">{names(views.get(r.id)!.able.map((x) => x.name))} could learn it</span>
                ) : (
                  <span className="text-gray-500">{r.skill == null ? "Skill needed isn't known" : "Nobody yet"}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length === 0 && <p className="mt-3 text-sm text-gray-400">No recipes match that.</p>}
      <Note>Who knows what is from each character&apos;s last sync. &ldquo;Could learn&rdquo; goes by skill level only; some recipes also need a specialisation or a reputation. {SOURCES_NOTE}</Note>
    </main>
  );
}
