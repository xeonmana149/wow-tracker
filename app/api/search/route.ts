import { NextRequest, NextResponse } from "next/server";
import { itemHref, searchPlaces } from "../../../lib/placeSearch";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { findNamed } from "../../../lib/marketItems";
import { nameRank, namePatterns } from "../../../lib/nameSearch";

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

  const words = namePatterns(q);
  const items40 = (patterns: string[]) => {
    let rows = supabaseAdmin.from("items").select("id, name, quality_color, icon, icon_name");
    for (const p of patterns) rows = rows.filter("name", "imatch", p);
    return rows.order("name", { ascending: true }).limit(40);
  };
  const [startsRes, itemsRes, named, charactersRes, profilesRes] = await Promise.all([
    words.length ? items40([`^${words[0]}`, ...words.slice(1)]) : { data: [] },
    words.length ? items40(words) : { data: [] },
    findNamed(q, 40),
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
  const starts = (n: string) => ((nameRank(n, q) ?? 2) < 2 ? 0 : 1);
  // What's sold on the auction house has things the items table never got;
  // those open their auction page
  const listed = [...(startsRes.data ?? []), ...(itemsRes.data ?? [])];
  const have = new Set(listed.map((i) => i.id));
  const auctionOnly = new Set(named.filter((n) => !have.has(n.id)).map((n) => n.id));
  const extra = named.filter((n) => auctionOnly.has(n.id)).map((n) => ({ id: n.id, name: n.name, quality_color: n.color.slice(1), icon: n.icon || null, icon_name: null }));
  const items = [...new Map([...listed, ...extra].map((i) => [i.id, i])).values()]
    .sort((a, b) => starts(a.name) - starts(b.name) || a.name.length - b.name.length)
    .map((i) => {
      const href = itemHref(i.id, i.name);
      return { ...i, href: auctionOnly.has(i.id) && !href.startsWith("/encyclopedia/") ? `/auction/item/${i.id}` : href };
    })
    // An old Classic copy of an item that has its own page here isn't wanted twice
    .filter((i, _, all) => i.href.startsWith("/encyclopedia/") || !all.some((o) => o !== i && o.name === i.name && (o.href.startsWith("/encyclopedia/") || (i.href.startsWith("/auction/") && !o.href.startsWith("/auction/")))))
    .slice(0, LIMIT);

  type Row = { id: string; name: string; level: number; class: string; race: string; profiles: { profile_visibility: string | null } | null };
  const characters = ((charactersRes.data ?? []) as unknown as Row[])
    .filter((c) => c.profiles?.profile_visibility !== "private")
    .slice(0, LIMIT)
    .map((c) => ({ id: c.id, name: c.name, level: c.level, class: c.class, race: c.race }));

  return NextResponse.json({ items, characters, accounts: profilesRes.data ?? [], ...searchPlaces(q) });
}
