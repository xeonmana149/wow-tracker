/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { CLASS_NAMES, encyclopedia, placeText } from "../../../lib/encyclopedia";
import { iconUrlForFileId } from "../../../lib/icons";
import { encPeople } from "../../../lib/encyclopediaWho";
import { EncHeader, Ext, Note, RefLink, Section, SOURCES_NOTE, wowhead } from "../ui";
import { WhoFields } from "../who";

export const metadata = { title: "Trainers · Encyclopedia" };

// The class trainer guide that used to sit on the trainer window in game
// (Forever UI's Trainer.lua), plus where every kind of trainer stands
export default async function TrainersPage({ searchParams }: { searchParams: Promise<{ class?: string; who?: string; show?: string }> }) {
  const sp = await searchParams;
  const E = encyclopedia();
  const classes = Object.entries(CLASS_NAMES).filter(([id]) => E.trainerSpells.has(id));
  const people = await encPeople();
  const who = people.find((x) => x.id === sp.who) ?? null;
  const own = who ? classes.find(([, name]) => name === who.cls)?.[0] : undefined;
  const cls = own ?? (sp.class && E.trainerSpells.has(sp.class) ? sp.class : classes[0][0]);
  const show = who ? (sp.show ?? "") : "";
  const spells = (E.trainerSpells.get(cls) ?? []).filter((s) => !who || (show === "now" ? s.level <= who.level : show === "later" ? s.level > who.level : true));
  const npc = (id: unknown, name: unknown) => {
    const n = E.npcs.get(Number(id));
    return n ? <RefLink r={{ kind: "npc", id: String(n.id), name: n.name }} /> : <span className="text-gray-200">{String(name)}</span>;
  };
  const side = (s: unknown) => (s === "A" ? "Alliance" : s === "H" ? "Horde" : "");
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Trainers" active="/encyclopedia/trainers" sub="Class spells by level, and where weapon, pet and profession trainers are." who={who?.id} />
      <form className="mb-3 flex flex-wrap gap-2">
        <WhoFields people={people} who={who} show={show} filters={[["now", "Can learn at their level"], ["later", "Still to come"]]} any="Pick a class below" />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      {who && <p className="mb-3 text-sm text-gray-400">{who.name} is a level {who.level} {who.cls}. The site doesn&apos;t know which spells are already learned.</p>}
      <div className="mb-3 flex flex-wrap gap-1 text-xs">
        {classes.map(([id, name]) => (
          <Link key={id} href={`/encyclopedia/trainers?class=${id}`} className={`rounded px-2 py-1 ${id === cls ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}>
            {name}
          </Link>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <Section title={`${CLASS_NAMES[cls]} spells`} count={spells.length}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-400">
                <th className="p-1 text-right">Level</th>
                <th className="p-1">Spell</th>
                <th className="p-1">Rank</th>
                <th className="p-1">Note</th>
              </tr>
            </thead>
            <tbody>
              {spells.map((s) => {
                const icon = iconUrlForFileId(s.icon);
                return (
                  <tr key={s.spellId} className="border-t border-neutral-700/50">
                    <td className="p-1 text-right tabular-nums text-gray-400">{s.level}</td>
                    <td className="p-1">
                      <span className="inline-flex items-center gap-2">
                        {icon && <img src={icon} alt="" width={18} height={18} className="rounded-sm" />}
                        <Ext href={wowhead("spell", s.spellId)}>{s.name}</Ext>
                      </span>
                    </td>
                    <td className="p-1 text-gray-400">{s.rank || ""}</td>
                    <td className="p-1 text-xs text-gray-500">{[s.talent && "Talent (rank 1 from the talent)", s.quest && `Quest: ${s.quest}`, s.raceMask && "Some races only"].filter(Boolean).join(" · ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
        <div className="grid gap-3 lg:grid-cols-2">
          <Section title="Weapon trainers" count={E.weaponTrainers.length}>
            <ul className="flex flex-col gap-2 text-sm">
              {E.weaponTrainers.map((t) => (
                <li key={t.npc}>
                  {npc(t.npc, t.name)}
                  <span className="ml-2 text-xs text-gray-500">{[t.city, side(t.side), placeText(t.map ? { mapID: t.map, x: t.x, y: t.y } : null)].filter(Boolean).join(" · ")}</span>
                  <div className="text-xs text-gray-400">{(t.skills ?? []).map((k: number) => E.weaponSkillNames[String(k)] ?? k).join(", ")}</div>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Pet trainers" count={E.petTrainers.length}>
            <ul className="flex flex-col gap-1 text-sm">
              {E.petTrainers.map((t) => (
                <li key={t.npc}>
                  {npc(t.npc, t.name)}
                  <span className="ml-2 text-xs text-gray-500">{[t.city, side(t.side), placeText(t.map ? { mapID: t.map, x: t.x, y: t.y } : null)].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <Section title="Profession trainers">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {Object.entries(E.professionTrainers)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([prof, list]) => (
                <div key={prof}>
                  <div className="text-xs uppercase text-gray-500">{prof}</div>
                  <ul className="mt-1 flex flex-col gap-1 text-sm">
                    {(list as unknown[][]).map((t) => (
                      <li key={String(t[0])}>
                        {npc(t[0], t[1])}
                        <span className="ml-2 text-xs text-gray-500">{[t[2], side(t[3]), placeText(Number(t[4]) ? { mapID: Number(t[4]), x: Number(t[5]), y: Number(t[6]), zone: t[7] as string } : null)].filter(Boolean).join(" · ")}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </Section>
      </div>
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
