import Link from "next/link";
import { cookies } from "next/headers";
import CurrencyCost from "../../CurrencyCost";
import { currencyName, toPurse } from "../../../lib/currencies";
import { currencyShop } from "../../../lib/itemSources";
import { supabase } from "../../../lib/supabase";
import { WHO_COOKIE } from "../../../lib/whoCookie";
import { EncHeader, Note } from "../ui";

export const metadata = { title: "Currencies · Encyclopedia" };

// What each currency buys, and who holds how much (2026-12-24)
export default async function CurrenciesPage() {
  const [shop, jar, people] = await Promise.all([
    currencyShop(),
    cookies(),
    supabase.from("characters").select("id, name, faction, purse:pvp->purse").eq("hidden", false).order("name"),
  ]);
  const ids = [...new Set([...shop.values()].flatMap((l) => l.map((x) => x.id)))];
  const { data: items } = ids.length ? await supabase.from("items").select("id, name, quality_color").in("id", ids) : { data: [] };
  const named = new Map((items ?? []).map((i) => [i.id as number, i]));
  const holders = (people.data ?? []).map((c) => ({ ...c, purse: toPurse(c.purse) }));
  const me = holders.find((h) => h.id === jar.get(WHO_COOKIE)?.value);
  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <EncHeader title="Currencies" active="/encyclopedia/currencies" sub="What vendors sell for Reals, Marks and other currencies, and who has how many." />
      {[...shop].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => {
        const have = holders.filter((h) => (h.purse?.[name.toLowerCase()] ?? 0) > 0).sort((a, b) => b.purse![name.toLowerCase()] - a.purse![name.toLowerCase()]);
        return (
          <section key={name} className="mb-4 rounded bg-neutral-800 p-4">
            <h2 className="text-lg font-bold">{currencyName(name, 2)}</h2>
            <p className="mt-1 text-sm text-gray-400">
              {have.length ? have.map((h) => `${h.name} has ${h.purse![name.toLowerCase()].toLocaleString("en-US")}`).join(" · ") : holders.some((h) => h.purse) ? "Nobody here has any." : "How many each of you has shows after a sync with tracker addon 1.9.34 or newer."}
            </p>
            <ul className="mt-3 divide-y divide-neutral-700/60 text-sm">
              {[...list].sort((a, b) => (named.get(a.id)?.name ?? "").localeCompare(named.get(b.id)?.name ?? "")).map((x) => {
                const i = named.get(x.id);
                return (
                  <li key={`${x.id}-${x.v.id}`} className="grid gap-x-4 py-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <Link href={`/auction/item/${x.id}`} className="font-semibold hover:underline" style={{ color: i?.quality_color ? `#${i.quality_color}` : undefined }}>{i?.name ?? `Item ${x.id}`}</Link>
                    <span className="text-gray-300"><CurrencyCost price={x.v.tokens!} purse={me?.purse} /><span className="text-gray-500"> · {x.v.name}{x.v.zone && `, ${x.v.zone}`}{x.v.faction && ` (${x.v.faction})`}</span></span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <Note>Undermine Real prices are from Wowhead. The rest fill in by themselves: when anyone with tracker addon 1.9.34 or newer opens a vendor that takes a currency, its prices are added here after their next sync.{me ? ` Counts beside items are ${me.name}'s.` : ""}</Note>
    </main>
  );
}
