import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { gearItem } from "../../../../lib/gearItem";
import { roleOf, specKey, specName, specsOf } from "../../../../lib/enchants";
import { marketFor } from "../../../../lib/goals";
import { RACE_FACTION } from "../../../../lib/options";
import { RAID_PULLS, raidReady } from "../../../../lib/raidReady";
import { supabase } from "../../../../lib/supabase";
import { Empty, Panel, ago } from "../../../auction/ui";
import EnchantsCard from "../EnchantsCard";
import { EnchantProvider } from "../enchantData";
import ReadyList from "./ReadyList";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Raid checklist · WoW Forever Tracker" };
const ROLES = { tank: "tanks", healer: "healers", ranged: "hunters", caster: "casters", melee: "melee" };

export default async function ReadyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: c } = await supabase.from("characters").select("id, name, class, race, level, faction, main_spec, main_role").eq("id", id).single();
  if (!c) notFound();
  const { data: gear } = await supabase.from("equipped_gear").select("slot, item_id, item_name, tooltip").eq("character_id", id).in("slot", ["Main Hand", "Off Hand"]);
  const key = specKey(c.class, c.main_spec, c.main_role) ?? specsOf(c.class)[0];
  const weapon = (slot: string) => { const g = gear?.find((x) => x.slot === slot); return g && Array.isArray(g.tooltip) ? gearItem(g.item_id ?? 0, g.item_name ?? "", "", null, g.tooltip as string[]) : null; };
  const main = weapon("Main Hand");
  const skill = main?.weapon?.skill;
  const m = await marketFor(c.faction ?? RACE_FACTION[c.race] ?? null);
  const role = key ? roleOf(key) : "melee";
  const groups = key && c.level >= 60 ? await raidReady(key, role, m, skill ? /Axes|Swords|Daggers|Polearms/.test(skill) : null, !!main?.twoHand, !!weapon("Off Hand")?.weapon) : [];

  return (
    <main className="mx-auto max-w-[1100px] p-4 md:p-6">
      <Link href={`/character/${id}#goals`} className="text-sm text-amber-300 hover:underline">← {c.name}</Link>
      <h1 className="mt-2 text-3xl font-bold">Raid checklist</h1>
      {!groups.length ? <div className="mt-4"><Empty>This is for level 60 characters. {c.name} is level {c.level}.</Empty></div> : (
        <>
          <p className="mt-1 text-gray-400">What top {ROLES[role]} have on when they pull a Hyjal Summit boss, for {c.name} ({specName(key)}).</p>
          <div className="mt-4 space-y-4">
            <ReadyList id={id} name={c.name} groups={groups} />
            <EnchantProvider characterId={id}><EnchantsCard characterName={c.name} /></EnchantProvider>
            <Panel>
              <h2 className="text-lg font-bold">World buffs</h2>
              <p className="mt-1 text-sm text-gray-300">
                {RAID_PULLS.worldBuffs.length ? `Some raiders had ${RAID_PULLS.worldBuffs.join(", ")}.` : `Nothing to collect. None of the ${RAID_PULLS.pulls} raiders checked had a Classic world buff, such as Songflower Serenade or Rallying Cry of the Dragonslayer, when they pulled.`}
              </p>
            </Panel>
          </div>
          <p className="mt-4 text-xs text-gray-500">
            From {RAID_PULLS.pulls} top-ranked raiders on Warcraft Logs Forever, {RAID_PULLS.fetched}. Shares show what is common, not a simulation of what is best, and some elixirs may not work together. Amounts are for a 3-hour raid without deaths. Potions used mid-fight aren&apos;t in this data: see <Link href="/plans?tab=raid" className="text-amber-300 hover:underline">all raid consumables</Link>. Ticks are kept in this browser.{m ? ` Prices from ${ago(m.snapT)}.` : ""}
          </p>
        </>
      )}
    </main>
  );
}
