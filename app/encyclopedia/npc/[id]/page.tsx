import { notFound } from "next/navigation";
import { encyclopedia, placeText } from "../../../../lib/encyclopedia";
import { EncHeader, Ext, Facts, Note, RefLink, RefList, Section, SOURCES_NOTE, wowhead } from "../../ui";
import SourceMark from "../../../SourceMark";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${encyclopedia().npcs.get(Number(id))?.name ?? "NPC"} · Encyclopedia` };
}

export default async function NpcPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = encyclopedia().npcs.get(Number(id));
  if (!n) notFound();
  const level = n.level ? (n.maxLevel && n.maxLevel !== n.level ? `${n.level}–${n.maxLevel}` : String(n.level)) : null;
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title={n.name} active="/encyclopedia/npcs" sub={[n.title && `<${n.title}>`, level && `Level ${level}`, n.zone].filter(Boolean).join(" · ")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="Details">
          <Facts
            rows={[
              ["Type", [n.type, n.family, n.classification && n.classification !== "normal" ? n.classification : null].filter(Boolean).join(" · ")],
              ["Side", n.side],
              ["Location", placeText(n.location, n.zone) ?? n.zone],
              ["Boss of", n.boss && <RefLink r={n.boss.dungeon} />],
              ["Roles", [n.vendor && "Vendor", n.trainer && "Trainer", n.questGiver && "Quest giver"].filter(Boolean).join(", ")],
              ["Data", n.provider],
              ["Wowhead", <Ext key="w" href={n.url ?? wowhead("npc", n.id)}>NPC {n.id}</Ext>],
            ]}
          />
        </Section>
        {n.tame && (
          <Section title="Tameable">
            <Facts
              rows={[
                ["Family", <RefLink key="f" r={{ kind: "family", id: n.tame.family, name: n.tame.family }} />],
                ["Level", n.tame.level],
                ["Rare", n.tame.rare ? "Yes" : null],
                ["Note", n.tame.note],
                ["Teaches", n.tame.teaches.length ? n.tame.teaches.join(", ") : null],
              ]}
            />
          </Section>
        )}
        {(n.starts.length > 0 || n.ends.length > 0) && (
          <Section title="Quests">
            {n.starts.length > 0 && (
              <>
                <div className="text-xs uppercase text-gray-500">Starts</div>
                <RefList refs={n.starts} />
              </>
            )}
            {n.ends.length > 0 && (
              <>
                <div className="mt-3 text-xs uppercase text-gray-500">Ends</div>
                <RefList refs={n.ends} />
              </>
            )}
          </Section>
        )}
        {n.sells.length > 0 && (
          <Section title="Sells" count={n.sells.length}>
            <ul className="flex flex-col gap-1 text-sm">
              {n.sells.slice(0, 300).map((s) => (
                <li key={s.item.id}>
                  <RefLink r={s.item} />
                  {s.note && <span className="ml-2 text-xs text-gray-500">{s.note}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {n.drops.length > 0 && (
          <Section title="Drops" count={n.drops.length}>
            <ul className="flex flex-col gap-1 text-sm">
              {n.drops.slice(0, 300).map((d, i) => (
                <li key={`${d.item.id}:${i}`}>
                  <RefLink r={d.item} />
                  {d.chance != null && <span className="ml-2 text-xs tabular-nums text-gray-400">{d.chance}%</span>}
                  {d.classic && <span className="ml-2"><SourceMark k="classic" /></span>}
                </li>
              ))}
              {n.drops.length > 300 && <li className="text-xs text-gray-500">and {n.drops.length - 300} more</li>}
            </ul>
          </Section>
        )}
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
