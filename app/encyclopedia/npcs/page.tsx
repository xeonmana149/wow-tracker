import { encyclopedia } from "../../../lib/encyclopedia";
import { EncHeader, Note, Pager, PER_PAGE, pageOf, RefLink, SOURCES_NOTE } from "../ui";

export const metadata = { title: "NPCs · Encyclopedia" };

const ROLES: [string, string][] = [
  ["", "All NPCs"],
  ["vendor", "Vendors"],
  ["trainer", "Trainers"],
  ["questgiver", "Quest givers"],
  ["boss", "Dungeon bosses"],
  ["tame", "Tameable beasts"],
];

export default async function NpcsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { q = "", role = "", zone = "" } = sp;
  const E = encyclopedia();
  const all = [...E.npcs.values()];
  const zones = [...new Set(all.map((n) => n.zone).filter((z): z is string => !!z))].sort();
  const needle = q.trim().toLowerCase();
  const list = all
    .filter(
      (n) =>
        (!needle || n.name.toLowerCase().includes(needle) || (n.title ?? "").toLowerCase().includes(needle)) &&
        (!zone || n.zone === zone) &&
        (role === "" ||
          (role === "vendor" && n.vendor) ||
          (role === "trainer" && n.trainer) ||
          (role === "questgiver" && (n.questGiver || n.starts.length > 0)) ||
          (role === "boss" && !!n.boss) ||
          (role === "tame" && !!n.tame))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const page = pageOf(sp.page);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const field = "rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="NPCs" active="/encyclopedia/npcs" sub={`${list.length.toLocaleString()} NPCs`} />
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Name or title…" className={field} />
        <select name="role" defaultValue={role} className={field}>
          {ROLES.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <select name="zone" defaultValue={zone} className={field}>
          <option value="">Any zone</option>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
        <button className="rounded bg-amber-700 px-3 py-1 text-sm text-white">Filter</button>
      </form>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase text-gray-400">
            <th className="p-2">NPC</th>
            <th className="p-2">Level</th>
            <th className="p-2">Zone</th>
            <th className="hidden p-2 md:table-cell">Role</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((n) => (
            <tr key={n.id} className="border-t border-neutral-800">
              <td className="p-2">
                <RefLink r={{ kind: "npc", id: String(n.id), name: n.name }} />
                {n.title && <span className="ml-2 text-xs text-gray-500">&lt;{n.title}&gt;</span>}
              </td>
              <td className="p-2 tabular-nums text-gray-400">{n.level ? (n.maxLevel && n.maxLevel !== n.level ? `${n.level}–${n.maxLevel}` : n.level) : ""}</td>
              <td className="p-2 text-gray-400">{n.zone ?? ""}</td>
              <td className="hidden p-2 text-xs text-gray-500 md:table-cell">
                {[n.boss && "Boss", n.vendor && "Vendor", n.trainer && "Trainer", (n.questGiver || n.starts.length > 0) && "Quests", n.tame && (n.tame.rare ? "Rare tame" : "Tameable")].filter(Boolean).join(", ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={page} pages={pages} base="/encyclopedia/npcs" params={{ q, role, zone }} />
      <Note>{SOURCES_NOTE}</Note>
    </main>
  );
}
