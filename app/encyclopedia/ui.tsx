import Link from "next/link";
import type { ReactNode } from "react";
import { hrefOf, qualityOf, QUALITY_CLASS, type Ref } from "../../lib/encyclopedia";

// Shared pieces of the encyclopedia pages (lib/encyclopedia.ts has why)

export const CATEGORIES: { href: string; label: string }[] = [
  { href: "/encyclopedia/items", label: "Items" },
  { href: "/encyclopedia/npcs", label: "NPCs" },
  { href: "/encyclopedia/quests", label: "Quests" },
  { href: "/encyclopedia/dungeons", label: "Dungeons" },
  { href: "/encyclopedia/armory", label: "Armory" },
  { href: "/encyclopedia/professions", label: "Professions" },
  { href: "/encyclopedia/reputations", label: "Reputations" },
  { href: "/encyclopedia/currencies", label: "Currencies" },
  { href: "/encyclopedia/pets", label: "Pets" },
  { href: "/encyclopedia/books", label: "Library Books" },
  { href: "/encyclopedia/trainers", label: "Trainers" },
];

// Pages that can be seen for one character; moving between them keeps it
const FOR_WHO = new Set(["quests", "armory", "professions", "reputations", "trainers"].map((x) => `/encyclopedia/${x}`));

export function EncHeader({ title, sub, active, query, who }: { title: string; sub?: ReactNode; active?: string; query?: string; who?: string }) {
  return (
    <header className="mb-4">
      <div className="text-xs text-gray-500">
        <Link href="/encyclopedia" className="hover:underline">
          Encyclopedia
        </Link>
      </div>
      <h1 className="text-2xl font-bold">{title}</h1>
      {sub && <div className="mt-1 text-sm text-gray-400">{sub}</div>}
      <nav className="mt-3 flex flex-wrap gap-1">
        {CATEGORIES.map((c) => (
          <Link
            key={c.href}
            href={who && FOR_WHO.has(c.href) ? `${c.href}?who=${who}` : c.href}
            className={`rounded px-2 py-1 text-xs ${active === c.href ? "bg-amber-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}
          >
            {c.label}
          </Link>
        ))}
      </nav>
      <form action="/encyclopedia/search" className="mt-3 flex max-w-md gap-2">
        <input
          name="q"
          defaultValue={query}
          placeholder="Search items, NPCs, quests, sets…"
          className="min-w-0 flex-1 rounded bg-neutral-900 px-3 py-1.5 text-sm text-gray-100 outline-none ring-1 ring-neutral-700 focus:ring-amber-600"
        />
        <button className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white">Search</button>
      </form>
    </header>
  );
}

const KIND_LABEL: Record<string, string> = {
  item: "Item", npc: "NPC", quest: "Quest", object: "Object", set: "Gear set", faction: "Reputation", book: "Library Book", family: "Pet family",
  ability: "Pet ability", dungeon: "Dungeon", recipe: "Recipe",
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

// A link to another encyclopedia page; items take their quality's colour
export function RefLink({ r, className = "" }: { r: Ref; className?: string }) {
  const q = r.kind === "item" ? qualityOf(r.id) : null;
  const colour = q != null ? QUALITY_CLASS[q] ?? "" : "text-amber-200";
  return (
    <Link href={hrefOf(r)} className={`hover:underline ${colour} ${className}`}>
      {r.name}
    </Link>
  );
}

export function Section({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  return (
    <section className="rounded bg-neutral-800 p-4">
      <h2 className="mb-2 font-bold">
        {title}
        {count != null && <span className="ml-2 text-xs font-normal text-gray-500">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v != null && v !== "" && v !== false);
  if (!shown.length) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-gray-500">{k}</dt>
          <dd className="text-gray-200">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RefList({ refs, empty = "None", limit = 200 }: { refs: Ref[]; empty?: string; limit?: number }) {
  if (!refs.length) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {refs.slice(0, limit).map((r) => (
        <li key={`${r.kind}:${r.id}`}>
          <RefLink r={r} />
          {r.sub && <span className="ml-2 text-xs text-gray-500">{r.sub}</span>}
        </li>
      ))}
      {refs.length > limit && <li className="text-xs text-gray-500">and {refs.length - limit} more</li>}
    </ul>
  );
}

export function Pager({ page, pages, base, params }: { page: number; pages: number; base: string; params: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    if (p > 1) sp.set("page", String(p));
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };
  return (
    <div className="mt-3 flex items-center gap-3 text-sm">
      {page > 1 ? <Link href={href(page - 1)} className="text-amber-300 hover:underline">← Previous</Link> : <span className="text-gray-600">← Previous</span>}
      <span className="text-gray-400">
        Page {page} of {pages}
      </span>
      {page < pages ? <Link href={href(page + 1)} className="text-amber-300 hover:underline">Next →</Link> : <span className="text-gray-600">Next →</span>}
    </div>
  );
}

export const PER_PAGE = 100;
export const pageOf = (v: string | undefined) => Math.max(1, Number(v) || 1);

export function wowhead(kind: "item" | "npc" | "quest" | "spell", id: number | string) {
  return `https://www.wowhead.com/forever/${kind}=${id}`;
}

export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
      {children}
    </a>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-6 max-w-3xl text-xs text-gray-500">{children}</p>;
}

export const SOURCES_NOTE =
  "Data from Forever KB, EverlookDB, WoW Forever Friends, Wowhead (WoW Forever) and OneForAll (GPL-3.0). Classic references are marked and may not match Forever; check in game.";
