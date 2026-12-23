import type { Metadata } from "next";
import Link from "next/link";
import { findRecipes, recipeInfo } from "../../lib/craftRequests";
import { ItemIcon } from "../auction/ui";
import Requests from "./Requests";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Crafting Requests · WoW Forever Tracker" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const id = Number(one(sp.recipe));
  const [recipe, found] = await Promise.all([Number.isInteger(id) && id > 0 ? recipeInfo(id) : null, q.length > 1 ? findRecipes(q) : null]);
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Crafting Requests</h1>
      <p className="mt-3 max-w-3xl text-gray-400">Ask a friend to craft something, agree who brings what, and follow it until it arrives. A request to one person stays between the two of you. One open to anyone shows for everybody who knows the recipe.</p>
      <form action="/requests" className="mt-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} aria-label="Search recipes" placeholder="What do you need crafted?" className="min-w-0 flex-1 rounded border border-neutral-600 bg-neutral-950 px-3 py-2 sm:max-w-md" />
        <button type="submit" className="tab-btn">Search</button>
      </form>
      {found && (
        <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {found.map((r) => (
            <li key={r.id}>
              <Link href={`/requests?recipe=${r.id}`} className="flex items-center gap-3 rounded border border-neutral-700 bg-neutral-900/80 p-3 hover:border-amber-500/60">
                <ItemIcon src={r.icon} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold" style={{ color: r.color }}>{r.name}</span>
                  <span className="text-xs text-gray-400">{r.prof} · {r.known ? `${r.known} ${r.known === 1 ? "character knows" : "characters know"} it` : "nobody here knows it"}</span>
                </span>
              </Link>
            </li>
          ))}
          {!found.length && <li className="text-gray-400">No recipe matches &quot;{q}&quot;.</li>}
        </ul>
      )}
      <Requests key={recipe?.id ?? 0} recipe={recipe} />
    </main>
  );
}
