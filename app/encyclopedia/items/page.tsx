import { encyclopedia, itemRef } from "../../../lib/encyclopedia";
import { EncHeader, Note, Pager, PER_PAGE, pageOf, RefLink, SOURCES_NOTE } from "../ui";

export const metadata = { title: "Items · Encyclopedia" };

const QUALITIES = ["Poor", "Common", "Uncommon", "Rare", "Epic", "Legendary"];

export default async function ItemsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { q = "", quality = "", slot = "", source = "" } = sp;
  const E = encyclopedia();
  const all = [...E.items.values()];
  const slots = [...new Set(all.map((i) => i.slot).filter((s): s is string => !!s))].sort();
  const sourceTypes = [...new Set(all.flatMap((i) => i.sources.map((s) => s.type)))].sort();
  const needle = q.trim().toLowerCase();
  const list = all
    .filter((i) => (!needle || i.name.toLowerCase().includes(needle)) && (quality === "" || i.quality === Number(quality)) && (!slot || i.slot === slot) && (!source || i.sources.some((s) => s.type === source)))
    .sort((a, b) => (b.itemLevel ?? 0) - (a.itemLevel ?? 0) || a.name.localeCompare(b.name));
  const page = pageOf(sp.page);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const select = "rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Items" active="/encyclopedia/items" sub={`${list.length.toLocaleString()} items`} />
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Name contains…" className={select} />
        <select name="quality" defaultValue={quality} className={select}>
          <option value="">Any quality</option>
          {QUALITIES.map((n, i) => (
            <option key={n} value={i}>{n}</option>
          ))}
        </select>
        <select name="slot" defaultValue={slot} className={select}>
          <option value="">Any slot</option>
          {slots.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select name="source" defaultValue={source} className={select}>
          <option value="">Any source</option>
          {sourceTypes.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">Item</th>
            <th className="p-2">Slot</th>
            <th className="p-2 text-right">Item level</th>
            <th className="p-2 text-right">Req. level</th>
            <th className="hidden p-2 md:table-cell">Source</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((i) => (
            <tr key={i.id} className="border-t border-neutral-800">
              <td className="p-2">
                <RefLink r={itemRef(i.id, i.name)} />
              </td>
              <td className="p-2 text-gray-400">{i.slot ?? i.itemClass ?? ""}</td>
              <td className="p-2 text-right tabular-nums text-gray-400">{i.itemLevel ?? ""}</td>
              <td className="p-2 text-right tabular-nums text-gray-400">{i.requiredLevel ?? ""}</td>
              <td className="hidden max-w-[360px] truncate p-2 text-xs text-gray-500 md:table-cell">{i.summary ?? [...new Set(i.sources.map((s) => s.type))].join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={page} pages={pages} base="/encyclopedia/items" params={{ q, quality, slot, source }} />
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
