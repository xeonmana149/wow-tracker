import { NextRequest, NextResponse } from "next/server";
import { itemHref, searchPlaces } from "../../../lib/placeSearch";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

// Combined top-bar search (2026-09-30: "the search function at the top
// should be items plus characters, plus accounts"; dungeons, bosses and
// recipes since 2026-12-24) - one endpoint, small capped lists, since this
// feeds a quick dropdown (app/SearchBox.tsx), not a full results page.
//
// Uses supabaseAdmin because `characters` and `profiles` are RLS-scoped to
// their owner, so what's private has to be left out here: private accounts,
// and characters their player has hidden.

const LIMIT = 6;
const EMPTY = { items: [], characters: [], accounts: [], dungeons: [], bosses: [], recipes: [] };

export async function GET(req: NextRequest) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json(EMPTY);
  // % and _ are wildcards in ilike
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;

  const items40 = (pattern: string) =>
    supabaseAdmin.from("items").select("id, name, quality_color, icon, icon_name").ilike("name", pattern).order("name", { ascending: true }).limit(40);
  const [startsRes, itemsRes, charactersRes, profilesRes] = await Promise.all([
    items40(like.slice(1)),
    items40(like),
    supabaseAdmin
      .from("characters")
      .select("id, name, level, class, race, profiles!user_id(profile_visibility)")
      .ilike("name", like)
      .not("hidden", "is", true)
      .order("level", { ascending: false })
      .limit(LIMIT * 3),
    supabaseAdmin
      .from("profiles")
      .select("id, display_name, avatar_icon")
      .ilike("display_name", like)
      .or("profile_visibility.is.null,profile_visibility.neq.private")
      .order("display_name", { ascending: true })
      .limit(LIMIT),
  ]);

  // Names that start with what was typed come first
  const low = q.toLowerCase();
  const starts = (n: string) => (n.toLowerCase().startsWith(low) ? 0 : 1);
  const items = [...new Map([...(startsRes.data ?? []), ...(itemsRes.data ?? [])].map((i) => [i.id, i])).values()]
    .sort((a, b) => starts(a.name) - starts(b.name) || a.name.length - b.name.length)
    .map((i) => ({ ...i, href: itemHref(i.id, i.name) }))
    // An old Classic copy of an item that has its own page here isn't wanted twice
    .filter((i, _, all) => i.href.startsWith("/encyclopedia/") || !all.some((o) => o.name === i.name && o.href.startsWith("/encyclopedia/")))
    .slice(0, LIMIT);

  type Row = { id: string; name: string; level: number; class: string; race: string; profiles: { profile_visibility: string | null } | null };
  const characters = ((charactersRes.data ?? []) as unknown as Row[])
    .filter((c) => c.profiles?.profile_visibility !== "private")
    .slice(0, LIMIT)
    .map((c) => ({ id: c.id, name: c.name, level: c.level, class: c.class, race: c.race }));

  return NextResponse.json({ items, characters, accounts: profilesRes.data ?? [], ...searchPlaces(q) });
}
