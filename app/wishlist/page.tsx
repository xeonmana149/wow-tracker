import type { Metadata } from "next";
import Link from "next/link";
import { groupWishlist, type GroupWish } from "../../lib/groupWishlist";
import { toPurse } from "../../lib/currencies";
import { supabase } from "../../lib/supabase";
import { RUN_CLASS_COLORS } from "../../lib/runs";
import { PRIORITY_STYLE } from "../../lib/wishlistShare";
import GoalNext, { plannerHref } from "../GoalNext";
import { Chance, MarkKey } from "../SourceMark";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Group Wishlist · WoW Forever Tracker" };

// What everyone has chosen to share (2026-12-24, from the site review)
export default async function WishlistPage({ searchParams }: { searchParams: Promise<{ by?: string | string[] }> }) {
  const [{ by }, wishes] = await Promise.all([
    searchParams,
    groupWishlist().catch((e) => {
      console.error("wishlist:", e);
      return null;
    }),
  ]);
  const people = by === "person";
  const { data: held } = wishes?.length ? await supabase.from("characters").select("id, purse:pvp->purse").in("id", [...new Set(wishes.map((w) => w.who.id))]) : { data: null };
  const purses = new Map((held ?? []).map((h) => [h.id as string, toPurse(h.purse)]));
  const groups = new Map<string, { title: string; href: string | null; place: string | null; list: GroupWish[] }>();
  for (const w of wishes ?? []) {
    const place = w.action?.at?.place ?? null;
    const alone = w.action && (w.action.craft || w.action.vendor || w.action.buy);
    const [key, title] = people ? [w.who.id, w.who.name] : place ? [`1${place}`, place] : alone ? ["2", "Vendors, crafting and auctions"] : ["3", "Source not known"];
    if (!groups.has(key)) groups.set(key, { title, href: people ? `/character/${w.who.id}` : w.action?.at?.guide ?? null, place: people ? null : place, list: [] });
    groups.get(key)!.list.push(w);
  }
  // Places that help the most first; the rest after them
  const shown = [...groups].sort(([a, x], [b, y]) => (people ? 0 : Number(!x.place) - Number(!y.place)) || y.list.length - x.list.length || a.localeCompare(b)).map(([, g]) => g);
  const tab = (on: boolean) => `tab-btn px-3 py-1.5 text-sm ${on ? "tab-btn-active" : ""}`;

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Group Wishlist</h1>
      <p className="mt-3 text-gray-400">
        What everyone&apos;s after, so you know what to pass on. Add yours from the <b>Pre-BiS &amp; wishlist</b> tab on your character&apos;s page. Items somebody has ticked off or is wearing aren&apos;t shown.
      </p>
      {!wishes ? (
        <p className="mt-6 text-red-400">The wishlist couldn&apos;t load. Try again in a minute.</p>
      ) : wishes.length === 0 ? (
        <p className="mt-6 rounded bg-neutral-800 p-4 text-gray-300">Nobody has shared an item yet.</p>
      ) : (
        <>
          <nav aria-label="Group by" className="mt-4 flex gap-1.5">
            <Link href="/wishlist" aria-current={!people ? "page" : undefined} className={tab(!people)}>By place</Link>
            <Link href="/wishlist?by=person" aria-current={people ? "page" : undefined} className={tab(people)}>By person</Link>
          </nav>
          <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
            {shown.map((g) => (
              <section key={g.title} className="min-w-0 rounded border border-neutral-700 bg-neutral-800 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg">{g.href ? <Link href={g.href} className="hover:underline">{g.title}</Link> : g.title}</h2>
                  {g.place && <Link href={plannerHref(g.place)} className="text-xs text-amber-300 hover:underline">Plan a run</Link>}
                </div>
                <ul className="mt-1 divide-y divide-neutral-700/60">
                  {g.list.map((w) => (
                    <li key={w.id} className="py-2">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        {w.itemId ? (
                          <Link href={`/auction/item/${w.itemId}`} className="font-semibold hover:underline" style={{ color: w.color ? `#${w.color.replace("#", "")}` : undefined }}>{w.name}</Link>
                        ) : (
                          <span className="font-semibold">{w.name}</span>
                        )}
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${PRIORITY_STYLE[w.priority]}`}>{w.priority}</span>
                        {!people && (
                          <span className="text-xs text-gray-400">
                            <Link href={`/character/${w.who.id}`} className="font-semibold hover:underline" style={{ color: RUN_CLASS_COLORS[w.who.cls] }}>{w.who.name}</Link>
                            {w.who.owner && ` (${w.who.owner})`}
                          </span>
                        )}
                      </p>
                      {g.place ? (
                        <p className="text-xs text-gray-400">
                          {w.action!.at!.boss ?? `Quest: ${w.action!.at!.quest}`}
                          {w.action!.at!.chance ? <> · <Chance text={`${+w.action!.at!.chance.toFixed(1)}%`} forever={w.action!.at!.forever} /></> : null}
                        </p>
                      ) : (
                        w.action && <div className="mt-1"><GoalNext action={w.action} buy purse={purses.get(w.who.id)} /></div>
                      )}
                      {w.note && !(w.action?.at && w.note.includes(w.action.at.place)) && <p className="text-xs text-gray-400">“{w.note}”</p>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <MarkKey show={["forever", "classic"]} className="mt-4" />
        </>
      )}
    </main>
  );
}
