import Link from "next/link";
import { notFound } from "next/navigation";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { recipeViews } from "../../../../lib/encyclopediaWho";
import { EncHeader, Facts, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";
import SourceMark from "../../../SourceMark";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().recipes.get(decodeURIComponent(id))?.name ?? "Recipe"} · Encyclopedia` };
}

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const E = encyclopedia();
  const r = E.recipes.get(decodeURIComponent(id));
  if (!r) notFound();
  const plan = r.plan ? E.items.get(Number(r.plan.id)) : null;
  const group = (await recipeViews([r])).get(r.id)!;
  const planSources = plan?.sources.filter((s) => s.type !== "Teaches") ?? [];
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader
        title={r.name}
        active="/encyclopedia/professions"
        sub={
          <>
            <Link href={`/encyclopedia/professions?p=${encodeURIComponent(r.profession)}`} className="hover:underline">
              {r.profession}
            </Link>
            {r.skill != null && ` · skill ${r.skill}`}
            {r.category && ` · ${r.category}`}
          </>
        }
      />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Recipe">
          <Facts
            rows={[
              ["Makes", r.makes && <RefLink r={r.makes} />],
              ["Learned from", r.plan ? <RefLink r={r.plan} /> : "A profession trainer"],
              ["Merchant's Favor", r.favorCost != null ? `${r.favorCost} Favor` : null],
              ["Known by", group.known.length ? group.known.map((k) => k.character).join(", ") : "Nobody in your group yet"],
              ["Could learn it", group.able.length ? group.able.map((x) => `${x.name} (${x.skills.get(r.profession)})`).join(", ") : null],
            ]}
          />
        </Section>
        <Section title="Reagents" count={r.reagents.length}>
          <ul className="flex flex-col gap-1 text-sm">
            {r.reagents.map((g) => (
              <li key={g.item.id}>
                <span className="text-gray-400">{g.count}× </span>
                <RefLink r={g.item} />
              </li>
            ))}
          </ul>
        </Section>
        {planSources.length > 0 && (
          <Section title="Where to get the recipe" count={planSources.length}>
            <ul className="flex flex-col gap-1 text-sm">
              {planSources.slice(0, 100).map((s, i) => (
                <li key={i}>
                  <span className="mr-2 text-xs text-gray-500">{s.type}</span>
                  {s.ref ? <RefLink r={s.ref} /> : <span className="text-gray-300">{s.note}</span>}
                  {s.chance != null && <span className="ml-2 text-xs text-gray-400">{s.chance}%</span>}
                  {s.cost && <span className="ml-2 text-xs text-gray-400">{s.cost}</span>}
                  {s.standing && <span className="ml-2 text-xs text-gray-400">{s.standing}</span>}
                  {s.classic && <span className="ml-2"><SourceMark k="classic" /></span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
