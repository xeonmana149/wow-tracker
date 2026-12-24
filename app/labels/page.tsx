import type { Metadata } from "next";
import { getMarket } from "../../lib/marketView";
import { vendorFrom, VENDOR_READ } from "../../lib/marketItems";
import { ago } from "../auction/ui";
import SourceMark, { type Mark } from "../SourceMark";

export const metadata: Metadata = { title: "What the labels mean · WoW Forever Tracker" };
export const dynamic = "force-dynamic";

const ROWS: { k: Mark; means: string; where: string }[] = [
  { k: "forever", means: "WoW Forever's own data. It comes from Blizzard, or from Wowhead's Forever pages.", where: "Auction listings, most vendor prices, and drop chances Wowhead has for Forever." },
  { k: "recorded", means: "Seen in game by someone here, through the addon or a combat log.", where: "Runs, damage, loot, kills, farming trips and what your loot sold for." },
  { k: "estimate", means: "Worked out from what the site can see. Good for comparing, but it can be off.", where: "Auction sales, crafting and resale profit, farming gold an hour and damage gain from upgrades." },
  { k: "classic", means: "Classic's number, used when there's nothing better for Forever. Forever has changed some of these.", where: "Some drop chances, some item stats and a few vendor prices." },
  { k: "old", means: "It was right once, but hasn't been checked for a while. Look in game before you spend gold on it.", where: "Auction prices more than 3 hours old, and vendor prices Blizzard's data doesn't include." },
];

export default async function LabelsPage() {
  const m = await getMarket(null).catch(() => null);
  const n = { forever: 0, old: 0, classic: 0 };
  for (const i of Object.values(m?.info ?? {})) if (i[4] > 0) n[vendorFrom(i)]++;
  const count = (x: number) => x.toLocaleString("en-US");
  return (
    <main className="mx-auto max-w-[900px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">What the labels mean</h1>
      <p className="mt-3 text-gray-300">The small labels beside numbers say where each one comes from, so you know which to trust.</p>
      <dl className="mt-5 divide-y divide-neutral-700 rounded-lg border border-neutral-700 bg-neutral-900/80">
        {ROWS.map((r) => (
          <div key={r.k} className="grid gap-1 p-4 sm:grid-cols-[7rem_1fr]">
            <dt className="text-base"><SourceMark k={r.k} /></dt>
            <dd className="text-sm">
              <p className="text-gray-100">{r.means}</p>
              <p className="mt-1 text-gray-400">{r.where}</p>
            </dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 text-xl font-bold">How sure an estimate is</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-300">
        <li><b>Auction sales:</b> high confidence needs at least 20 sold over 4 days, and medium needs 5 over 2. A cancelled auction looks like a sale, so the counts run high.</li>
        <li><b>Farming:</b> high confidence needs 5 trips to the same place, and medium needs 2.</li>
        <li><b>Drops:</b> the Collection Log shows how many recorded kills each count comes from. A few kills don&apos;t say much about the real chance.</li>
        <li><b>GearScore:</b> worked out here from item level, rarity and slot, with the same formula as the TacoTip and OneForAll addons. It uses the gear from each character&apos;s last sync, and doesn&apos;t count enchants or stats.</li>
        <li><b>Parses:</b> percentiles are always Warcraft Logs&apos; own. DPS and healing on the Performance page are the tracker&apos;s, from your combat logs.</li>
      </ul>
      {m && (
        <>
          <h2 className="mt-8 text-xl font-bold">Prices right now</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-300">
            <li>Auction prices are from {ago(m.snapT)}. New ones come in about once an hour.</li>
            <li>{count(n.forever)} vendor prices are Blizzard&apos;s, and each is checked again about every 3 days.</li>
            <li>{count(n.old)} vendor prices were read from the game in {VENDOR_READ}. Blizzard&apos;s data doesn&apos;t have them, so they can&apos;t be checked again.</li>
            <li>{count(n.classic)} vendor prices are Classic&apos;s. They&apos;re never used to suggest a deal.</li>
          </ul>
        </>
      )}
    </main>
  );
}
