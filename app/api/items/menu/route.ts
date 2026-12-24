import { NextRequest, NextResponse } from "next/server";
import { SLOT_INVENTORY } from "../../../../lib/bisSlots";
import { encyclopedia } from "../../../../lib/encyclopedia";
import { marketHouses, readSite } from "../../../../lib/marketCollector";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

// GET /api/items/menu?id=123: what the right-click menu on items can offer
// for one (app/ItemMenu.tsx).
export type MenuItem = {
  name: string;
  color: string | null;
  slot: string | null; // the gear slot it goes in
  guide: boolean; // has an encyclopedia page
  market: boolean; // has been on the auction house
  price: number; // copper each right now, 0 when none are listed
  known: boolean; // in the items table, so a character's lists can hold it
};

const SLOT_OF = new Map(Object.entries(SLOT_INVENTORY).reverse().flatMap(([slot, types]) => types.map((t) => [t, slot] as const)));

export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "id needed" }, { status: 400 });
  const house = marketHouses()[0];
  const [{ data: row, error }, site] = await Promise.all([
    supabaseAdmin.from("items").select("name, quality_color, inventory_type").eq("id", id).maybeSingle(),
    house ? readSite(house).catch(() => null) : null,
  ]);
  const enc = encyclopedia().items.get(id);
  const name = row?.name ?? enc?.name;
  if (!name) return NextResponse.json({ error: error ? "Couldn't look that up." : "Unknown item." }, { status: error ? 502 : 404 });
  const s = site?.items[id];
  const [, , , min, listed] = s?.r ?? [0, -1, 0, 0, 0];
  const answer: MenuItem = {
    name,
    color: row?.quality_color ? `#${row.quality_color.replace(/^#/, "")}` : null,
    slot: SLOT_OF.get(row?.inventory_type ?? "") ?? null,
    guide: !!enc,
    market: !!s,
    price: s && listed > 0 ? min : 0,
    known: !!row,
  };
  return NextResponse.json(answer, { headers: { "Cache-Control": error ? "no-store" : "public, max-age=300, s-maxage=600" } });
}
