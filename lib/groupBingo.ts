// Server-only. Group bingo (2026-12-24): a card of 16 goals each week that
// everyone here works on together. The card comes from the week's date, so
// everybody has the same one, and squares fill in from runs, posts and game
// statistics. Nothing is ticked by hand.
//
// Half of it is drops, like OSRS clan bingo: an item counts every time it
// drops in one of our runs, whoever wins it. Every goal can be done again
// next week, so nothing that runs out (badges, levels, new items) is here.
//
// Changing the goals or PLACES changes the cards, past ones too.

import "server-only";
import { competitionData, during, FISH, type Char, type WeekData } from "./competitions";
import { summarizeBosses } from "./runBosses";
import { clearsByPlace } from "./runRecords";
import { lootOf, type ReviewRun } from "./runReview";
import { isRaid } from "./runs";
import { supabase } from "./supabase";
import { addWeeks, weekStart } from "./weeks";

export const FIRST_CARD = "2026-12-21";
export type Square = { key: string; text: string; n: number; need: number; who: string[]; href: string | null };
export type Card = { week: string; squares: Square[]; done: number; lines: number[][] };
const SIZE = 4;

type Post = { kind: string; label: string; user_id: string | null; character_name: string | null };
type Hit = { who: string[]; n?: number; href?: string | null };
type Drop = { item: string; q: number; r: ReviewRun };
type Ctx = { drops: Drop[];  d: WeekData; runs: ReviewRun[]; clears: { place: string; r: ReviewRun }[]; posts: (Post & { user: string })[]; here: (r: ReviewRun) => Char[]; users: (r: ReviewRun) => string[]; gained: (stats: number[]) => Hit[]; w: { start: number; end: number } };
type Goal = { key: string; text: string; need?: number; hits: (c: Ctx) => Hit[] };

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const at = (r: ReviewRun) => Date.parse(r.started_at) / 1000;
const link = (r: ReviewRun) => `/runs?run=${r.id}`;
const died = (r: ReviewRun, names: string[]) => (r.data.deaths ?? []).some((x) => names.includes(low(x.name)));

const looted = (r: ReviewRun) => lootOf(Object.assign({}, ...[r, ...r.alsoLoggedBy].map((l) => l.data.addon ?? {})), r.data.group).rows;

const PLACES = ["Stratholme (Live)", "Stratholme (Undead)", "Scholomance", "Blackrock Depths", "Lower Blackrock Spire", "Upper Blackrock Spire", "Dire Maul (East)", "Dire Maul (West)", "Dire Maul (North)"];
const posted = (kind: string, re?: RegExp) => (c: Ctx): Hit[] => c.posts.filter((p) => p.kind === kind && (!re || re.test(p.label))).map((p) => ({ who: [p.user] }));

// Items that drop in our dungeons and raids most weeks
const seen = (item: string, need: number, text = need > 1 ? `See ${need} ${item}s drop` : `See ${item} drop`): Goal => ({ key: `drop ${item}`, text, need, hits: (c) => dropped(c, (d) => d.item === item) });
const dropped = (c: Ctx, is: (d: Drop) => boolean): Hit[] => c.drops.filter(is).map((d) => ({ who: c.users(d.r), href: link(d.r) }));
const SETS = /^(Lightforge|Beaststalker's|Dreadmist|Shadowcraft|Wildheart|Magister's|Devout) | of (Valor|Elements)$/;
const COMMON: Goal[] = [
  seen("Dark Rune", 20), seen("Righteous Orb", 6), seen("Star Ruby", 8, "See 8 Star Rubies drop"), seen("Thorium Lockbox", 8, "See 8 Thorium Lockboxes drop"),
  seen("Essence of Undeath", 12, "See 12 Essence of Undeath drop"), seen("Skin of Shadow", 8, "See 8 Skin of Shadow drop"), seen("Tarnished Undermine Real", 25), seen("Corruptor's Scourgestone", 90),
  seen("Bottled Screams", 6, "See 6 Bottled Screams drop"), seen("Frayed Abomination Stitching", 11), seen("Aquamarine", 5), seen("Sealed Artisan's Writ", 9),
  { key: "drop sets", text: "See 20 dungeon set pieces drop", need: 20, hits: (c) => dropped(c, (d) => SETS.test(d.item)) },
  { key: "drop epics", text: "See 12 epics drop", need: 12, hits: (c) => dropped(c, (d) => d.q >= 4) },
  { key: "drop blues", text: "See 300 blue items drop", need: 300, hits: (c) => dropped(c, (d) => d.q === 3) },
];
// One of these is a bit of luck
const CHASE: Goal[] = ["Ancient Bone Bow", "Don Mauricio's Band of Domination", "Skull of Burning Shadows", "Hammer of the Grand Crusader", "Piccolo of the Flaming Fire", "The Cruel Hand of Timmy", "Redemption", "Doomshot", "Screeching Bow", "Traveler's Backpack", "Masterwork Crimson Hammer", "Brilliant Chromatic Scale"].map((x) => seen(x, 1));

// Sized from the three weeks before the first card, to be about a normal
// week for the three of them together
const POOL: Goal[] = [
  { key: "duo", text: "Clear 3 dungeons with a friend", need: 3, hits: (c) => c.clears.filter(({ r }) => !isRaid(r) && c.users(r).length > 1).map(({ r }) => ({ who: c.users(r), href: link(r) })) },
  { key: "trio", text: "Get three of you into one run", hits: (c) => c.runs.filter((r) => c.users(r).length > 2).map((r) => ({ who: c.users(r), href: link(r) })) },
  { key: "three", text: "Clear 8 different dungeons", need: 8, hits: (c) => [...new Map(c.clears.filter(({ r }) => !isRaid(r)).map((x) => [x.place, x.r])).values()].map((r) => ({ who: c.users(r), href: link(r) })) },
  { key: "raidboss", text: "Beat 12 raid bosses", need: 12, hits: (c) => c.runs.filter(isRaid).flatMap((r) => summarizeBosses(r).filter((b) => b.killed).map(() => ({ who: c.users(r), href: link(r) }))) },
  { key: "bosses", text: "Beat 175 bosses", need: 175, hits: (c) => c.runs.map((r) => ({ who: c.users(r), n: summarizeBosses(r).filter((b) => b.killed).length, href: link(r) })) },
  { key: "alive", text: "Clear 10 dungeons without any of you dying", need: 10, hits: (c) => c.clears.filter(({ r }) => !isRaid(r) && !died(r, c.here(r).map((x) => low(x.name)))).map(({ r }) => ({ who: c.users(r), href: link(r) })) },
  { key: "clean", text: "Clear 8 dungeons where nobody in the group dies", need: 8, hits: (c) => c.clears.filter(({ r }) => !isRaid(r) && !(r.data.deaths ?? []).length).map(({ r }) => ({ who: c.users(r), href: link(r) })) },
  { key: "revenge", text: "Beat a boss that wiped you first, 5 times", need: 5, hits: (c) => c.runs.flatMap((r) => summarizeBosses(r).some((b) => { const i = b.attempts.findIndex((a) => a.kill); return b.attempts.slice(0, Math.max(0, i)).some((a) => a.deaths > 0); }) ? [{ who: c.users(r), href: link(r) }] : []) },
  { key: "roll", text: "Win 50 rolls with 90 or more", need: 50, hits: (c) => c.runs.flatMap((r) => looted(r).flatMap((x) => {
    const y = x.roll?.rows.find((z) => low(z.name) === low(x.roll?.winner));
    const who = y && (y.roll ?? 0) >= 90 && c.here(r).find((h) => low(h.name) === low(y.name));
    return who ? [{ who: [who.user], href: link(r) }] : [];
  })) },
  { key: "fish", text: "Catch 80 fish", need: 80, hits: (c) => c.gained([FISH]) },
  { key: "rare", text: "Kill a rare", hits: posted("rare_kill") },
  { key: "pvp", text: "Win 40 fights against other players", need: 40, hits: posted("pvp_kill") },
  { key: "craft", text: "Deliver a crafting request", hits: (c) => c.d.crafts.filter((x) => during(c.w, x.at)).map((x) => ({ who: [x.crafter], href: "/requests" })) },
  { key: "fall", text: "Fall to your death 5 times", need: 5, hits: posted("pve_death", /fell to their death/) },
  { key: "help", text: "Interrupt or dispel 400 times on runs", need: 400, hits: (c) => c.runs.flatMap((r) => r.data.group.flatMap((p) => {
    const x = c.here(r).find((h) => low(h.name) === low(p.name));
    return x ? [{ who: [x.user], n: (p.interrupts || 0) + (p.dispels || 0) }] : [];
  })) },
];

// The same numbers every time for the same week
function random(seed: string) {
  let a = 2166136261;
  for (const ch of seed) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(l: T[], rnd: () => number): T[] {
  const a = [...l];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function goalsFor(week: string): Goal[] {
  const rnd = random(`bingo ${week}`);
  const places = shuffled(PLACES, rnd).slice(0, 2).map((place): Goal => ({ key: `place ${place}`, text: `Clear ${place}`, hits: (c) => c.clears.filter((x) => x.place === place).map(({ r }) => ({ who: c.users(r), href: link(r) })) }));
  const drops = [...shuffled(COMMON, rnd).slice(0, 5), ...shuffled(CHASE, rnd).slice(0, 3)];
  return shuffled([...places, ...drops, ...shuffled(POOL, rnd).slice(0, SIZE * SIZE - places.length - drops.length)], rnd);
}

const LINES = [
  ...Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => r * SIZE + c)),
  ...Array.from({ length: SIZE }, (_, c) => Array.from({ length: SIZE }, (_, r) => r * SIZE + c)),
  Array.from({ length: SIZE }, (_, i) => i * (SIZE + 1)),
  Array.from({ length: SIZE }, (_, i) => (i + 1) * (SIZE - 1)),
];

async function build(week: string): Promise<Card> {
  const w = { start: weekStart(week), end: weekStart(addWeeks(week, 1)) };
  const iso = (t: number) => new Date(t * 1000).toISOString();
  const [d, { data, error }] = await Promise.all([
    competitionData(),
    supabase.from("activity_log").select("kind, label, user_id, character_name")
      .in("kind", ["rare_kill", "pvp_kill", "pve_death"])
      .gte("created_at", iso(w.start)).lt("created_at", iso(w.end)).order("created_at").limit(1000),
  ]);
  if (error) throw new Error(error.message);
  const byName = new Map(d.chars.map((c) => [low(c.name), c]));
  const names = new Map(d.players.map((p) => [p.id, p.name]));
  const here = (r: ReviewRun) => r.data.group.flatMap((p) => byName.get(low(p.name)) ?? []);
  const inWeek = (r: ReviewRun) => during(w, at(r));
  const runs = d.runs.filter((r) => inWeek(r) && here(r).length);
  const ctx: Ctx = {
    d, w, here, runs,
    drops: runs.flatMap((r) => looted(r).map((x) => ({ item: x.item, q: x.q, r }))),
    users: (r) => [...new Set(here(r).map((c) => c.user))],
    clears: [...clearsByPlace(d.runs)].flatMap(([place, l]) => l.filter((r) => inWeek(r) && here(r).length).map((r) => ({ place, r }))),
    posts: (data as Post[]).flatMap((p) => {
      const user = p.character_name ? byName.get(low(p.character_name))?.user : p.user_id && names.has(p.user_id) ? p.user_id : undefined;
      return user ? [{ ...p, user }] : [];
    }),
    gained: (stats) => d.chars.map((c) => ({ who: [c.user], n: stats.reduce((n, s) => n + (d.gains[week]?.[`${c.id}|${s}`] ?? 0), 0) })),
  };
  const squares = goalsFor(week).map((g): Square => {
    const hits = g.hits(ctx).filter((h) => (h.n ?? 1) > 0);
    const n = hits.reduce((s, h) => s + (h.n ?? 1), 0);
    return { key: g.key, text: g.text, need: g.need ?? 1, n, who: [...new Set(hits.flatMap((h) => h.who))].map((u) => names.get(u) ?? "Unknown"), href: hits.find((h) => h.href)?.href ?? null };
  });
  const full = (i: number) => squares[i].n >= squares[i].need;
  return { week, squares, done: squares.filter((_, i) => full(i)).length, lines: LINES.filter((l) => l.every(full)) };
}

const KEEP_MS = 5 * 60 * 1000;
const kept = new Map<string, { at: number; data: Promise<Card> }>();
export function bingoCard(week: string): Promise<Card> {
  const had = kept.get(week);
  if (had && Date.now() - had.at < KEEP_MS) return had.data;
  const entry = { at: Date.now(), data: build(week) };
  kept.set(week, entry);
  entry.data.catch(() => {
    if (kept.get(week) === entry) kept.delete(week);
  });
  return entry.data;
}
