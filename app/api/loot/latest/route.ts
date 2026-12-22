import { NextResponse } from "next/server";
import { supabase } from "../../../../lib/supabase";
import { cachedRuns } from "../../../../lib/runCache";
import { wowheadItemByName } from "../../../../lib/wowheadItem";

// The latest big drop (2026-12-11, "add last big drop won with a name ...
// with a working tooltip"), for the top bar: the newest epic or legendary
// one of our characters won or looted, from the Activity feed's item rows
// (lib/activityExtras.ts itemLabel). Recipes don't count.
export const revalidate = 120;

// "Wasa Darkshot looted Crystalstring Hornbow (Epic) in The Barrow Deeps (in a group with Diyos Forever)"
// "Diyos Forever won Spellshock Leggings (Epic) in Scholomance with a Need roll of 87"
const LABEL = /^(.+?) (won|looted) (.+?)(?: x\d+)? \((Epic|Legendary)\)(?: in (.+?))?(?: with (?:a |an )?.*?roll of \d+)?(?: \(in a group with .+\))?$/;
const RECIPE = /^(Pattern|Plans|Formula|Recipe|Schematic|Design|Manual|Technique): /;

export async function GET() {
  const { data } = await supabase
    .from("activity_log")
    .select("character_id, label, created_at")
    .in("kind", ["item_won", "item_looted"])
    .order("created_at", { ascending: false })
    .limit(40);
  for (const row of data ?? []) {
    const m = String(row.label).match(LABEL);
    if (!m) continue;
    const [, player, verb, itemName, quality, where] = m;
    if (RECIPE.test(itemName)) continue;
    // Our own characters only (2026-12-11, "only accounts from website
    // like diyos"), not randoms in their groups
    const { data: who } = await supabase.from("characters").select("id, class").eq("name", player).limit(1).maybeSingle();
    if (!who) continue;
    const { data: item } = await supabase.from("items").select("id, name, icon_name").eq("name", itemName).limit(1).maybeSingle();
    // A new item the site doesn't list yet: its id from what the group's
    // addons saw in the raid, its icon from Wowhead
    // (or else both from Wowhead's search by name)
    const seenId = (item?.id as number | undefined) ?? (await idFromRuns(itemName, row.created_at));
    const byName = seenId ? null : await wowheadItemByName(itemName).catch(() => null);
    const id = seenId ?? byName?.id;
    const icon = (item?.icon_name as string | null | undefined) ?? byName?.icon ?? (id ? await wowheadIcon(id) : null);
    return NextResponse.json({
      player,
      playerId: who.id,
      playerClass: who.class ?? null,
      verb,
      item: { id: id ?? null, name: itemName, icon: icon ?? null, quality: quality.toLowerCase() },
      where: where ?? null,
      at: row.created_at,
    });
  }
  return NextResponse.json(null);
}

// The item's id from the addon loot of runs around the time it dropped
async function idFromRuns(name: string, at: string): Promise<number | null> {
  const t = Date.parse(at);
  // From the in-memory copy of every run (lib/runCache: egress)
  const data = (
    await cachedRuns((r) => Date.parse(r.started_at) <= t + 3600_000 && Date.parse(r.ended_at) >= t - 3600_000, 10)
  ).map((r) => ({ addon: (r.data?.addon ?? null) as Record<string, { got?: { id?: number; item?: string }[] }> | null }));
  for (const r of (data ?? []) as { addon: Record<string, { got?: { id?: number; item?: string }[] }> | null }[]) {
    for (const s of Object.values(r.addon ?? {})) {
      const hit = (s.got ?? []).find((g) => g.item === name && g.id);
      if (hit?.id) return hit.id;
    }
  }
  return null;
}

async function wowheadIcon(id: number): Promise<string | null> {
  try {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { next: { revalidate: 86400 * 7 } });
    const j = (await res.json()) as { icon?: string };
    return j.icon ?? null;
  } catch {
    return null;
  }
}
