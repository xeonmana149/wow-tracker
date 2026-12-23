import { encyclopedia } from "../../../lib/encyclopedia";
import { canPickUp, encPeople } from "../../../lib/encyclopediaWho";
import { EncHeader, Note, Pager, PER_PAGE, pageOf, RefLink, SOURCES_NOTE } from "../ui";
import { WhoFields } from "../who";

export const metadata = { title: "Quests · Encyclopedia" };

export default async function QuestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { q = "", zone = "", side = "", min = "", max = "", kind = "" } = sp;
  const people = await encPeople();
  const who = people.find((x) => x.id === sp.who) ?? null;
  const E = encyclopedia();
  const all = [...E.quests.values()];
  const zones = [...new Set(all.map((x) => x.zone).filter((z): z is string => !!z))].sort();
  const needle = q.trim().toLowerCase();
  const lo = Number(min) || 0;
  const hi = Number(max) || 999;
  const list = all
    .filter((x) => {
      if (who && !canPickUp(x, who)) return false;
      if (needle && !x.name.toLowerCase().includes(needle)) return false;
      if (zone && x.zone !== zone) return false;
      if (side && x.side && x.side.toLowerCase() !== side && x.side.toLowerCase() !== "both") return false;
      const lvl = x.level ?? 0;
      if (lvl && (lvl < lo || lvl > hi)) return false;
      if (kind === "dungeon" && !x.dungeon) return false;
      if (kind === "repeatable" && !x.repeatable) return false;
      if (kind === "class" && !x.classes.length) return false;
      return true;
    })
    .sort((a, b) => ((a.level ?? 0) - (b.level ?? 0)) * (who ? -1 : 1) || a.name.localeCompare(b.name));
  const page = pageOf(sp.page);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const field = "rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Quests" active="/encyclopedia/quests" sub={`${list.length.toLocaleString()} quests`} who={who?.id} />
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Name contains…" className={field} />
        <select name="zone" defaultValue={zone} className={field}>
          <option value="">Any zone</option>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
        <select name="side" defaultValue={side} className={field}>
          <option value="">Both sides</option>
          <option value="alliance">Alliance</option>
          <option value="horde">Horde</option>
        </select>
        <select name="kind" defaultValue={kind} className={field}>
          <option value="">All quests</option>
          <option value="dungeon">Dungeon quests</option>
          <option value="class">Class quests</option>
          <option value="repeatable">Repeatable</option>
        </select>
        <input name="min" defaultValue={min} placeholder="Min level" className={`${field} w-24`} inputMode="numeric" />
        <input name="max" defaultValue={max} placeholder="Max level" className={`${field} w-24`} inputMode="numeric" />
        <WhoFields people={people} who={who} show="" filters={[]} any="Anyone can pick up" />
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      {who && <p className="mb-3 text-sm text-gray-400">Quests {who.name} is the right level, side and class for, highest first. The site can&apos;t see which are already finished, or whether an earlier quest in a chain comes first.</p>}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">Quest</th>
            <th className="p-2 text-right">Level</th>
            <th className="p-2">Zone</th>
            <th className="hidden p-2 md:table-cell">Side</th>
            <th className="hidden p-2 md:table-cell">Rewards</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((x) => (
            <tr key={x.id} className="border-t border-neutral-800">
              <td className="p-2">
                <RefLink r={{ kind: "quest", id: String(x.id), name: x.name }} />
                {x.repeatable && <span className="ml-2 text-xs text-gray-500">Repeatable</span>}
              </td>
              <td className="p-2 text-right tabular-nums text-gray-400">{x.level ?? ""}</td>
              <td className="p-2 text-gray-400">{x.dungeon?.name ?? x.zone ?? ""}</td>
              <td className="hidden p-2 text-gray-400 md:table-cell">{x.side ?? ""}</td>
              <td className="hidden max-w-[320px] truncate p-2 text-xs md:table-cell">
                {x.rewards.slice(0, 3).map((r, i) => (
                  <span key={r.item.id}>
                    {i > 0 && ", "}
                    <RefLink r={r.item} />
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={page} pages={pages} base="/encyclopedia/quests" params={{ q, zone, side, min, max, kind, who: who?.id }} />
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
