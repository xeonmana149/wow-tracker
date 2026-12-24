import Link from "next/link";
import { cookies } from "next/headers";
import CurrencyCost from "../../../CurrencyCost";
import { toPurse } from "../../../../lib/currencies";
import { vendorsFor } from "../../../../lib/itemSources";
import { supabase } from "../../../../lib/supabase";
import { WHO_COOKIE } from "../../../../lib/whoCookie";
import { Money, Panel } from "../../ui";

// Vendors that sell it for a currency, against what your character holds
export default async function VendorCosts({ id }: { id: number }) {
  const sold = (await vendorsFor(id)).filter((v) => v.tokens);
  if (!sold.length) return null;
  const who = (await cookies()).get(WHO_COOKIE)?.value;
  const { data } = who && /^[\w-]{36}$/.test(who) ? await supabase.from("characters").select("name, purse:pvp->purse").eq("id", who).eq("hidden", false).maybeSingle() : { data: null };
  const purse = toPurse(data?.purse);
  return (
    <Panel>
      <h2 className="text-lg font-bold">Sold for currency</h2>
      <ul className="mt-2 space-y-1 text-sm text-gray-300">
        {sold.map((v) => (
          <li key={v.id}>
            <b className="text-gray-100"><CurrencyCost price={v.tokens!} purse={purse} /></b>{v.copper ? <> and <Money c={v.copper} /></> : null} from {v.name}{v.zone && `, ${v.zone}`}{v.faction && ` (${v.faction})`}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-500">{purse ? `Counted from ${data!.name}'s last sync. ` : ""}<Link href="/encyclopedia/currencies" className="text-amber-300 hover:underline">All currencies</Link></p>
    </Panel>
  );
}
