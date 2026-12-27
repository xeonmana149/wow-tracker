import { NextRequest, NextResponse } from "next/server";
import { classCanUseSubclass } from "../../../../lib/classRequirements";
import type { SlotPick } from "../../../../lib/gearSets";
import { marketFor } from "../../../../lib/goals";
import { iconUrlForFileId, wowIconUrl } from "../../../../lib/icons";
import { nameRank } from "../../../../lib/nameSearch";
import { slotItems } from "../../../../lib/slotItems";

export const maxDuration = 60;
const PAGE = 30;
const QUALITY: Record<string, string[]> = { epic: ["#a335ee", "#ff8000"], rare: ["#0070dd"], uncommon: ["#1eff00"], common: ["#ffffff", "#9d9d9d"] };

// Items for a slot: GET ?slot=Hands[&q=][&stat=profFishing][&quality=rare]
//   [&cls=Paladin][&level=60][&ah=Horde][&only=1,2,3][&page=2]
// With a stat, the most of it first; else the highest item level.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const slot = p.get("slot") ?? "";
  const q = (p.get("q") ?? "").trim().slice(0, 60);
  const stat = p.get("stat") ?? "";
  const cls = p.get("cls");
  const level = Number(p.get("level")) || 0;
  const colors = QUALITY[p.get("quality") ?? ""];
  const only = p.has("only") ? new Set((p.get("only") ?? "").split(",").map(Number)) : null;
  const page = Math.max(1, Math.trunc(Number(p.get("page"))) || 1);
  try {
    const [all, market] = await Promise.all([slotItems(slot), p.get("ah") ? marketFor(p.get("ah")) : null]);
    const list = all.filter((i) =>
      (!q || nameRank(i.name, q) !== null) &&
      (!stat || (i.gives[stat] ?? 0) > 0) &&
      (!colors || colors.includes((i.color ?? "#ffffff").toLowerCase())) &&
      (!level || i.req <= level) &&
      (!cls || (classCanUseSubclass(cls, i.type) && (!i.classes || i.classes.includes(cls)))) &&
      (!market || (market.site.items[i.id]?.r[4] ?? 0) > 0) &&
      (!only || only.has(i.id))
    );
    list.sort((a, b) => (stat ? b.gives[stat] - a.gives[stat] : 0) || (q ? nameRank(a.name, q)! - nameRank(b.name, q)! : 0) || b.level - a.level || a.name.localeCompare(b.name));
    const items = list.slice((page - 1) * PAGE, page * PAGE).map((i): SlotPick => ({
      id: i.id, name: i.name, color: i.color ?? "#ffffff", icon: iconUrlForFileId(i.icon) ?? (i.iconName ? wowIconUrl(i.iconName) : null), level: i.level, req: i.req, type: i.type, gives: i.gives,
    }));
    return NextResponse.json({ items, total: list.length, pages: Math.ceil(list.length / PAGE) }, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    console.error("slot items:", e);
    return NextResponse.json({ error: "Couldn't search items" }, { status: 503 });
  }
}
