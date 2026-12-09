import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Armory · Encyclopedia" };

const GROUP_LABEL: Record<string, string> = { raid: "Raid sets", dungeon: "Dungeon sets", pvp: "PvP sets", crafted: "Crafted sets", world: "World sets", other: "Other sets" };

// Same order the in-game Armory used: Forever T1, then classic tiers and raids
function sectionOrder(name: string) {
  if (name.includes("Forever Tier 1")) return 1;
  const tier = name.match(/^Tier\s+(\d+)/);
  if (tier) return 10 + Number(tier[1]) * 10;
  if (name.includes("Molten Core")) return 25;
  if (name.includes("Onyxia")) return 26;
  if (name.includes("Zul'Gurub")) return 27;
  if (name.includes("Ruins of Ahn")) return 35;
  if (name.includes("Temple of Ahn")) return 36;
  return 100;
}

export default async function ArmoryPage({ searchParams }: { searchParams: Promise<{ armor?: string }> }) {
  const { armor = "" } = await searchParams;
  const E = encyclopedia();
  const all = [...E.sets.values()];
  const armors = [...new Set(all.map((s) => s.armor).filter((a): a is string => !!a))].sort();
  const list = all.filter((s) => !armor || s.armor === armor);
  const groups = new Map<string, Map<string, typeof list>>();
  for (const s of list) {
    const g = s.group ?? "other";
    const sec = s.section ?? "Other";
    if (!groups.has(g)) groups.set(g, new Map());
    const m = groups.get(g)!;
    m.set(sec, [...(m.get(sec) ?? []), s]);
  }
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Armory" active="/encyclopedia/armory" sub={`${list.length} gear sets`} />
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {["", ...armors].map((a) => (
          <a key={a} href={a ? `/encyclopedia/armory?armor=${encodeURIComponent(a)}` : "/encyclopedia/armory"} className={`rounded px-2 py-1 ${armor === a ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}>
            {a || "All armour"}
          </a>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {[...groups].map(([g, sections]) => (
          <Section key={g} title={GROUP_LABEL[g] ?? g}>
            {[...sections]
              .sort(([a], [b]) => sectionOrder(a) - sectionOrder(b) || a.localeCompare(b))
              .map(([sec, sets]) => (
                <div key={sec} className="mb-3">
                  {sections.size > 1 && <div className="text-xs uppercase text-gray-500">{sec}</div>}
                  <ul className="mt-1 grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    {sets
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((s) => (
                        <li key={s.id}>
                          <RefLink r={{ kind: "set", id: s.id, name: s.name }} />
                          <span className="ml-2 text-xs text-gray-500">{[s.armor, `${s.pieces.length} pieces`].filter(Boolean).join(" · ")}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
          </Section>
        ))}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
