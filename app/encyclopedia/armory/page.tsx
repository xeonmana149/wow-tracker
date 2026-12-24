import ListToggle from "../../ListToggle";
import { encyclopedia } from "../../../lib/encyclopedia";
import { encPeople, SET_FILTERS, setView, wanted } from "../../../lib/encyclopediaWho";
import { EncHeader, Note, Section, SOURCES_NOTE } from "../ui";
import { query, WhoFields } from "../who";
import Link from "next/link";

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

export default async function ArmoryPage({ searchParams }: { searchParams: Promise<{ armor?: string; who?: string; show?: string }> }) {
  const { armor = "", who: whoId, show = "" } = await searchParams;
  const people = await encPeople();
  const who = people.find((x) => x.id === whoId) ?? null;
  const want = who ? await wanted(who) : null;
  const E = encyclopedia();
  const all = [...E.sets.values()];
  const armors = [...new Set(all.map((s) => s.armor).filter((a): a is string => !!a))].sort();
  const views = new Map(who ? all.map((s) => [s.id, setView(s, who, want!.pieces)]) : []);
  const list = all.filter((s) => (!armor || s.armor === armor) && (!who || (show === "wearing" ? views.get(s.id)!.worn.length > 0 : show === "needed" ? views.get(s.id)!.want.length > 0 : true)));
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
      <EncHeader title="Armory" active="/encyclopedia/armory" sub={`${list.length} gear ${list.length === 1 ? "set" : "sets"}`} who={who?.id} />
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {["", ...armors].map((a) => (
          <Link key={a} href={`/encyclopedia/armory${query({ armor: a, who: who?.id, show })}`} className={`rounded px-2 py-1 ${armor === a ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}>
            {a || "All armour"}
          </Link>
        ))}
      </div>
      <form className="mb-3 flex flex-wrap gap-2">
        {armor && <input type="hidden" name="armor" value={armor} />}
        <WhoFields people={people} who={who} show={show} filters={SET_FILTERS} />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      {show && !who && <p className="mb-3 text-sm text-amber-300">Pick a character to use that filter.</p>}
      {who && show === "needed" && <p className="mb-3 text-sm text-gray-400">{want!.suggested ? `${who.name} has no ${want!.label} list of their own, so this uses a guide's.` : want!.pieces.length ? `From ${who.name}'s ${want!.label} list.` : `${who.name} has no ${want!.label} list yet.`} <ListToggle server={want!.label === "BiS" ? "bis" : "prebis"} refresh /></p>}
      {list.length === 0 && <p className="text-sm text-gray-400">No sets match that.</p>}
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
                          <Link href={`/encyclopedia/set/${encodeURIComponent(s.id)}${query({ who: who?.id })}`} className="text-amber-200 hover:underline">{s.name}</Link>
                          <span className="ml-2 text-xs text-gray-500">{[s.armor, `${s.pieces.length} pieces`].filter(Boolean).join(" · ")}</span>
                          {who && views.get(s.id)!.worn.length > 0 && <span className="ml-2 text-xs text-green-300">{views.get(s.id)!.worn.length} worn</span>}
                          {who && views.get(s.id)!.want.length > 0 && <span className="ml-2 text-xs text-amber-300">wants {views.get(s.id)!.want.length}</span>}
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
