import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { guideList, prebuiltSetsForClass } from "../../lib/bis";
import { toPurse } from "../../lib/currencies";
import { PREBIS_SELECT } from "../../lib/gearTotals";
import { RACE_FACTION } from "../../lib/options";
import { ownedOf } from "../../lib/ownedGear";
import { supabase } from "../../lib/supabase";
import { listsOf } from "../../lib/trackedLists";
import { WHO_COOKIE } from "../../lib/whoCookie";
import CurrencyCard from "../character/[id]/CurrencyCard";
import { EnchantProvider } from "../character/[id]/enchantData";
import EnchantsCard from "../character/[id]/EnchantsCard";
import GearLists from "../character/[id]/GearLists";
import PreBisCard from "../character/[id]/PreBisCard";
import Loadouts from "../character/[id]/sets/Loadouts";
import WishlistCard from "../character/[id]/WishlistCard";
import NextUpgrades from "../upgrades/NextUpgrades";
import WhoseGear, { type GearPerson } from "./WhoseGear";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gear Planner · WoW Forever Tracker" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const isId = (s: string | undefined) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : null);

// Pre-BiS, BiS, gear sets and the wishlist of one character (2026-12-27; a
// tab of the character page before). Without ?who=, the character picked on
// the dashboard.
export default async function GearPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const who = isId(one(q.who)) ?? isId((await cookies()).get(WHO_COOKIE)?.value);
  const { data } = await supabase.from("characters").select("id, name, class, level, user_id").eq("hidden", false).order("level", { ascending: false }).order("name");
  const people = (data ?? []) as GearPerson[];
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Gear Planner</h1>
          <p className="mt-2 text-gray-400">Pre-BiS, BiS, gear sets for anything you do, and what&apos;s still missing.</p>
        </div>
        <WhoseGear people={people} who={who} />
      </div>
      {who && <Planner id={who} />}
    </main>
  );
}

async function Planner({ id }: { id: string }) {
  const [{ data: character }, { data: gear }, { data: talentRows }, { data: wishlist }, { data: prebisRows }, prebisList, bisList] = await Promise.all([
    supabase.from("characters").select("id, name, class, race, level, faction, main_spec, user_id, pvp").eq("id", id).maybeSingle(),
    supabase.from("equipped_gear").select("slot, item_name, item_id, item_quality").eq("character_id", id),
    supabase.from("character_talents").select("slot, tree, rank").eq("character_id", id),
    supabase.from("character_wishlist").select("id, item_id, item_name, note, priority, obtained").eq("character_id", id).order("created_at", { ascending: true }),
    supabase.from("character_prebis").select(PREBIS_SELECT).eq("character_id", id).order("created_at", { ascending: true }),
    listsOf([id], "prebis").then((l) => l.get(id) ?? null, () => null),
    listsOf([id], "bis").then((l) => l.get(id) ?? null, () => null),
  ]);
  if (!character) return <p className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-300">That character isn&apos;t here. Choose another above.</p>;
  const faction = RACE_FACTION[character.race];
  const points: Record<string, number> = {};
  for (const r of talentRows ?? []) if (r.slot !== 2) points[r.tree] = (points[r.tree] ?? 0) + r.rank;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prebis = (prebisRows ?? []).map((r: any) => ({ id: r.id, item_id: r.item_id, slot: r.slot, item: Array.isArray(r.items) ? (r.items[0] ?? null) : (r.items ?? null) }));
  return (
    <EnchantProvider key={character.id} characterId={character.id} on={character.level >= 60}>
      <p className="mt-3 text-sm"><Link href={`/character/${character.id}`} className="text-amber-300 hover:underline">{character.name}&apos;s character page</Link></p>
      <Loadouts key={character.id} characterId={character.id} spec={character.main_spec} lists={{ prebis: prebisList, bis: bisList }}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
          {character.level >= 60 && <NextUpgrades characterId={character.id} characterName={character.name} ownerId={character.user_id} />}
          <GearLists
            enchants={<EnchantsCard brief characterName={character.name} />}
            characterId={character.id}
            characterName={character.name}
            ownerId={character.user_id}
            faction={character.faction ?? faction ?? null}
            purse={toPurse((character.pvp as { purse?: unknown } | null)?.purse)}
            owned={ownedOf(character.pvp)}
            worn={(gear ?? []).map((g) => ({ slot: g.slot, item_id: g.item_id, name: g.item_name, color: g.item_quality ? `#${g.item_quality.replace("#", "")}` : null }))}
            lists={{ prebis: prebisList, bis: bisList }}
          >
          <PreBisCard
            owned={ownedOf(character.pvp)}
            kind={bisList?.editable ? "bis" : "prebis"}
            characterId={character.id}
            ownerId={character.user_id}
            items={prebis}
            sets={prebuiltSetsForClass(character.class)}
            characterName={character.name}
            suggestedSetId={guideList(character.class, character.main_spec, points, bisList?.editable ? "bis" : "prebis")?.id ?? null}
            equipped={(gear ?? []).map((g) => ({ slot: g.slot, item_id: g.item_id }))}
            faction={character.faction ?? faction ?? null}
            purse={toPurse((character.pvp as { purse?: unknown } | null)?.purse)}
          />
          </GearLists>
          </div>
          <div className="min-w-0 space-y-4">
          <CurrencyCard name={character.name} raw={(character.pvp as { purse?: unknown } | null)?.purse} />
          <WishlistCard
            characterId={character.id}
            ownerId={character.user_id}
            items={wishlist ?? []}
            owned={ownedOf(character.pvp)}
            equipped={(gear ?? []).map((g) => g.item_id)}
          />
          </div>
      </div>
      </Loadouts>
    </EnchantProvider>
  );
}
