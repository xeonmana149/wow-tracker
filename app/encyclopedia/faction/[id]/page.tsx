import { notFound } from "next/navigation";
import { encyclopedia, placeText } from "../../../../lib/encyclopedia";
import { encPeople, standingNo } from "../../../../lib/encyclopediaWho";
import { EncHeader, Note, RefLink, Section, SOURCES_NOTE } from "../../ui";

const STANDINGS = ["Neutral", "Friendly", "Honored", "Revered", "Exalted"];
const STATUS_TEXT: Record<number, string> = { 0: "Not available in Forever according to the reference data", 2: "Source not confirmed" };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().factions.get(decodeURIComponent(id))?.name ?? "Reputation"} · Encyclopedia` };
}

export default async function FactionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ who?: string }> }) {
  const { id } = await params;
  const f = encyclopedia().factions.get(decodeURIComponent(id));
  if (!f) notFound();
  const { who: whoId } = await searchParams;
  const who = (await encPeople()).find((x) => x.id === whoId) ?? null;
  const at = who?.reps.get(f.name.toLowerCase())?.standing ?? 0;
  const byStanding = new Map<string, typeof f.rewards>();
  for (const r of f.rewards) byStanding.set(r.standing ?? "Other", [...(byStanding.get(r.standing ?? "Other") ?? []), r]);
  const order = (s: string) => (STANDINGS.indexOf(s) < 0 ? 99 : STANDINGS.indexOf(s));
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={f.name} active="/encyclopedia/reputations" sub={f.status != null ? STATUS_TEXT[f.status] : undefined} who={who?.id} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Quartermasters" count={f.vendors.length}>
          <ul className="flex flex-col gap-1 text-sm">
            {f.vendors.map((v) => (
              <li key={v.npc.id}>
                <RefLink r={v.npc} />
                <span className="ml-2 text-xs text-gray-500">{placeText(v.location, v.zone) ?? v.zone}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Rewards" count={f.rewards.length}>
          {[...byStanding]
            .sort(([a], [b]) => order(a) - order(b))
            .map(([standing, list]) => (
              <div key={standing} className="mb-3">
                <div className="text-xs uppercase text-gray-500">
                  {standing}
                  {who && standingNo(standing) > 0 && <span className={`ml-2 normal-case ${standingNo(standing) <= at ? "text-green-300" : "text-gray-400"}`}>{standingNo(standing) <= at ? `${who.name} has this` : "not yet"}</span>}
                </div>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                  {list.map((r) => (
                    <li key={r.item.id}>
                      <RefLink r={r.item} />
                      {r.type && r.type !== "other" && <span className="ml-2 text-xs text-gray-500">{r.type}</span>}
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
