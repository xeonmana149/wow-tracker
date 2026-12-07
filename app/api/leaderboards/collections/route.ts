import { NextResponse } from "next/server";
import { supabase } from "../../../../lib/supabase";
import { getArmoryCollections } from "../../../../lib/armory";

// Mount and pet counts for the Leaderboards table (2026-12-03, "add the
// collections leaderboard too"), read from each character's Forever armory
// pages (lib/armory.ts caches those for 3 hours). Characters the armory
// doesn't know are left out. Keyed by character id.
export const dynamic = "force-dynamic";
// 300 s since the Vercel Pro upgrade (2026-12-07, "improve anything you
// can improve due to us having the upgraded plan"): 60 s was the old
// plan's ceiling, and a slow Blizzard download timed this out.
export const maxDuration = 300;

const AT_ONCE = 4;

export async function GET() {
  const { data } = await supabase.from("characters").select("id, name, ruleset, hidden").limit(1000);
  const list = (data ?? []).filter((c) => !c.hidden && c.name);

  const counts: Record<string, { mounts: number; pets: number; mountsTotal: number; petsTotal: number }> = {};
  for (let i = 0; i < list.length; i += AT_ONCE) {
    await Promise.all(
      list.slice(i, i + AT_ONCE).map(async (c) => {
        const a = await getArmoryCollections(c.name, c.ruleset);
        if (!a) return;
        counts[c.id] = {
          mounts: a.mounts.filter((m) => m.collected).length,
          pets: a.pets.filter((p) => p.collected).length,
          mountsTotal: a.mounts.length,
          petsTotal: a.pets.length,
        };
      })
    );
  }

  return NextResponse.json(
    { counts },
    { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } }
  );
}
