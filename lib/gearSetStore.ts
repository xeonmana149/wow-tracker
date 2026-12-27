// Server-only. Gear sets (lib/gearSets.ts): one small file per account in the
// market bucket (gear-sets/<user id>.json), and everything a set's page shows
// looked up around it.

import "server-only";
import { enchantAsItem, enchantId, ENCHANTS } from "./enchants";
import { option } from "./enchantPlan";
import { foreverGear } from "./foreverGear";
import { gearItem, type GearItem } from "./gearItem";
import { cleanSet, cleanSetFile, MAX_SETS, type GearSet, type Had, type SetsView } from "./gearSets";
import { marketFor } from "./goals";
import { cleanHeld } from "./heldGear";
import { iconUrlForFileId, wowIconUrl } from "./icons";
import { getJsonOrThrow, putJson } from "./marketStore";
import { crafters } from "./marketView";
import { RACE_FACTION } from "./options";
import { cleanOwned } from "./ownedGear";
import { supabase } from "./supabase";
import { supabaseAdmin } from "./supabaseAdmin";

const file = (user: string) => `gear-sets/${user}.json`;
const read = async (user: string) => cleanSetFile(await getJsonOrThrow(file(user)));
const now = () => Math.floor(Date.now() / 1000);

type Row = { id: string; name: string; class: string; race: string; level: number; faction: string | null; user_id: string | null; hidden: boolean | null; owned: unknown; held: unknown };
type Worn = { slot: string; item_id: number | null; item_name: string | null; item_quality: string | null; item_icon: string | null; item_link: string | null; tooltip: unknown };
const COLUMNS = "id, name, class, race, level, faction, user_id, hidden, owned:pvp->owned, held:pvp->held";

const factionOf = (c: Pick<Row, "faction" | "race">) => c.faction ?? RACE_FACTION[c.race] ?? null;

// What a character has, and what the account's others could send them
function haveOf(me: Row, others: Row[], worn: Worn[]): SetsView["have"] {
  const have: Record<number, Had> = {};
  for (const o of others) {
    if (factionOf(o) !== factionOf(me)) continue;
    const held = cleanHeld(o.held);
    for (const [id, ench, bound, seen] of held?.list ?? []) if (!bound && seen === held!.t) have[id] = { how: "other", seen, who: o.name, ench: ench < 0 ? null : ench };
  }
  for (const id of cleanOwned(me.owned)) have[id] = { how: "had", seen: null, ench: null };
  const held = cleanHeld(me.held);
  for (const [id, ench, , seen] of held?.list ?? []) have[id] = { how: seen === held!.t ? "bags" : "had", seen, ench: ench < 0 ? null : ench };
  for (const g of worn) if (g.item_id) have[g.item_id] = { how: "worn", seen: null, ench: g.item_link ? enchantId(g.item_link) : null };
  return have;
}

// `user` is who's asking. `brief` leaves out what the items are, for the dashboard.
export async function setsView(characterId: string, user: string | null, brief = false): Promise<SetsView | null> {
  const { data, error } = await supabase.from("characters").select(COLUMNS).eq("id", characterId).maybeSingle();
  if (error) throw new Error(error.message);
  const c = data as unknown as Row | null;
  if (!c?.user_id) return null;
  const mine = c.user_id === user;
  if (c.hidden && !mine) return null;
  const [saved, gear, others, skills] = await Promise.all([
    read(c.user_id),
    supabase.from("equipped_gear").select("slot, item_id, item_name, item_quality, item_icon, item_link, tooltip").eq("character_id", characterId),
    supabase.from("characters").select(COLUMNS).eq("user_id", c.user_id).neq("id", characterId),
    supabase.from("character_professions").select("profession, skill").eq("character_id", characterId),
  ]);
  const bad = gear.error ?? others.error ?? skills.error;
  if (bad) throw new Error(bad.message);
  const worn = (gear.data ?? []) as Worn[];
  const sets = saved.sets[characterId] ?? [];
  const view: SetsView = {
    mine,
    character: { id: c.id, name: c.name, cls: c.class, level: c.level, faction: factionOf(c) },
    sets,
    items: {},
    enchants: {},
    worn: {},
    have: haveOf(c, (others.data ?? []) as unknown as Row[], worn),
    bags: cleanHeld(c.held)?.t ?? null,
    skills: Object.fromEntries((skills.data ?? []).map((s) => [s.profession as string, s.skill as number])),
  };
  if (brief) return view;

  const inSets = sets.flatMap((s) => Object.entries(s.slots));
  const ids = [...new Set([...inSets.flatMap(([, s]) => [s.id, ...s.alts]), ...worn.map((g) => g.item_id)].filter((n): n is number => !!n))];
  const wantsEnchant = inSets.some(([, s]) => s.ench);
  const [got, market, who] = await Promise.all([foreverGear(ids), wantsEnchant ? marketFor(view.character.faction) : null, wantsEnchant ? crafters() : null]);
  const lost = ids.filter((id) => !got.has(id));
  if (lost.length) {
    // No Forever tooltip for these: a name and picture at least
    const { data: rows } = await supabase.from("items").select("id, name, quality_color, icon, icon_name").in("id", lost);
    for (const r of rows ?? []) got.set(r.id, gearItem(r.id, r.name, r.quality_color ? `#${r.quality_color.replace("#", "")}` : "#ffffff", iconUrlForFileId(r.icon) ?? (r.icon_name ? wowIconUrl(r.icon_name) : null), []));
  }
  view.items = Object.fromEntries(got);
  for (const g of worn) {
    if (!g.item_id) continue;
    const lines = Array.isArray(g.tooltip) ? (g.tooltip as string[]) : [];
    let item: GearItem | undefined = got.get(g.item_id);
    // "... of the Bear": only the game knows which stats it rolled
    if (lines.length && (!item || (g.item_name && g.item_name !== item.name)))
      item = gearItem(g.item_id, g.item_name ?? lines[0], g.item_quality ? `#${g.item_quality.replace(/^#/, "")}` : (item?.color ?? "#ffffff"), item?.icon ?? (g.item_icon?.startsWith("http") ? g.item_icon : null), lines);
    if (!item) continue;
    const e = ENCHANTS.find((x) => x.id === enchantId(g.item_link));
    view.worn[g.slot] = { item, ench: e ? { id: e.id, label: e.label, item: enchantAsItem(e, g.slot) } : null };
  }
  for (const [slot, s] of inSets) {
    const e = s.ench && ENCHANTS.find((x) => x.id === s.ench);
    if (e && who) view.enchants[`${slot}|${e.id}`] ??= { label: e.label, item: enchantAsItem(e, slot), option: option(e, 0, market, who) };
  }
  return view;
}

export type Fail = "not-yours" | "bad" | "too-many";
async function owns(user: string, characterId: unknown): Promise<boolean> {
  if (typeof characterId !== "string") return false;
  const { data, error } = await supabaseAdmin.from("characters").select("user_id").eq("id", characterId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.user_id === user;
}

export async function putSet(user: string, characterId: unknown, raw: unknown): Promise<"ok" | Fail> {
  if (!(await owns(user, characterId))) return "not-yours";
  const set = cleanSet(raw);
  if (!set) return "bad";
  const f = await read(user);
  const list = f.sets[characterId as string] ?? [];
  const at = list.findIndex((s) => s.id === set.id);
  if (at < 0 && list.length >= MAX_SETS) return "too-many";
  const t = now();
  const next: GearSet = { ...set, made: at < 0 ? t : list[at].made, changed: t };
  f.sets[characterId as string] = at < 0 ? [...list, next] : list.map((s, i) => (i === at ? next : s));
  await putJson(file(user), f);
  return "ok";
}

export async function dropSet(user: string, characterId: unknown, id: unknown): Promise<"ok" | Fail> {
  if (!(await owns(user, characterId))) return "not-yours";
  const f = await read(user);
  f.sets[characterId as string] = (f.sets[characterId as string] ?? []).filter((s) => s.id !== id);
  await putJson(file(user), f);
  return "ok";
}

// A character's sets for the compare page
export async function setsOf(characterId: string, user: string | null): Promise<GearSet[]> {
  if (!user) return [];
  return (await read(user)).sets[characterId] ?? [];
}
