// Server-only. Crafting requests between players (2026-12-23, from the site
// review). The table is closed to browsers (sql/crafting-requests.sql), so
// everything goes through here, and a person only ever gets the requests
// they made, were asked for, or could take on.

import "server-only";
import { actionsFor, canRemove, cleanDraft, isWaitingOn, LIVE, next, type Action, type Side, type Status } from "./craftRequestRules";
import { bindsWhenMade } from "./goals";
import { costToBuy, crafterKey, crafters, getMarket, itemBasics, recipeById, searchRecipes, type Market, type Recipe } from "./marketView";
import { supabaseAdmin } from "./supabaseAdmin";

export type Material = { id: number; name: string; color: string; icon: string | null; need: number; each: number | null };
export type RecipeInfo = {
  id: number;
  name: string;
  color: string;
  icon: string | null;
  item: number | null;
  prof: string;
  makes: string | null; // "2" or "1-3" when it isn't one
  materials: Material[];
  cost: number | null; // every material for one craft, at today's listings
  bop: boolean;
  who: { user: string; owner: string; characters: string[] }[];
};
export type RequestView = {
  id: string;
  side: Side;
  status: Status;
  waiting: boolean;
  actions: Action[];
  removable: boolean;
  recipe: Omit<RecipeInfo, "who" | "bop" | "cost">;
  times: number;
  // Everything for all of them, at today's listings, by who brings it
  materials: (Material & { by: Side })[];
  cost: { requester: number | null; crafter: number | null };
  tip: number;
  note: string | null;
  requester: { name: string; character: string | null };
  crafter: { name: string; character: string | null } | null;
  created: string;
  updated: string;
};

type Row = {
  id: string; requester_id: string; requester_character: string | null; crafter_id: string | null; crafter_character: string | null;
  recipe_id: number; times: number; brings: number[]; tip_copper: number; note: string | null; status: Status; created_at: string; updated_at: string;
};

const TABLE = "crafting_requests";
// Too many at once is a mistake or a nuisance
const MAX_LIVE = 20;

// The table hasn't been made yet
export class NotSetUp extends Error {}
export class Refused extends Error {}
const check = (error: { code?: string; message: string } | null) => {
  if (!error) return;
  if (error.code === "PGRST205" || error.code === "42P01") throw new NotSetUp();
  throw new Error(error.message);
};

const market = () => getMarket(null).catch(() => null);

function describe(r: Recipe, m: Market | null): RequestView["recipe"] {
  const made = r.item && m ? itemBasics(m, r.item) : null;
  return {
    id: r.id,
    name: made?.name ?? r.name,
    color: made?.color ?? "#ffffff",
    icon: made?.icon ?? null,
    item: r.item,
    prof: r.prof,
    makes: r.qty[1] > 1 ? (r.qty[0] === r.qty[1] ? String(r.qty[0]) : `${r.qty[0]}-${r.qty[1]}`) : null,
    materials: materials(r, m, 1),
  };
}

function materials(r: Recipe, m: Market | null, times: number): Material[] {
  return r.reagents.map(([id, qty]) => {
    const b = m ? itemBasics(m, id) : { name: `Item ${id}`, color: "#ffffff", icon: null };
    const buy = m ? costToBuy(m, id, qty * times) : null;
    return { id, name: b.name, color: b.color, icon: b.icon, need: qty * times, each: buy && buy.got >= qty * times ? buy.cost / (qty * times) : null };
  });
}

const costOf = (l: Material[]) => (l.some((x) => x.each === null) ? null : Math.round(l.reduce((n, x) => n + x.each! * x.need, 0)));

// Accounts with a character that knows a recipe
async function knowers(r: Recipe): Promise<RecipeInfo["who"]> {
  const by = new Map<string, RecipeInfo["who"][number]>();
  for (const c of (await crafters()).get(crafterKey(r)) ?? []) {
    if (!c.user) continue;
    const e = by.get(c.user) ?? { user: c.user, owner: c.owner ?? c.character, characters: [] };
    e.characters.push(c.character);
    by.set(c.user, e);
  }
  return [...by.values()];
}

export async function recipeInfo(id: number): Promise<RecipeInfo | null> {
  const r = recipeById(id);
  if (!r) return null;
  const [m, who, bop] = await Promise.all([market(), knowers(r), r.item ? bindsWhenMade([r.item]) : new Set<number>()]);
  const d = describe(r, m);
  return { ...d, cost: costOf(d.materials), bop: !!r.item && bop.has(r.item), who };
}

// Recipes by name, the ones somebody here knows first
export async function findRecipes(q: string) {
  const [m, who] = await Promise.all([market(), crafters()]);
  return searchRecipes(q)
    .map((r) => ({ ...describe(r, m), known: (who.get(crafterKey(r)) ?? []).length }))
    .sort((a, b) => Number(b.known > 0) - Number(a.known > 0) || a.name.length - b.name.length)
    .slice(0, 20);
}

async function characterNames(user: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("characters").select("name, character_type, level").eq("user_id", user).eq("hidden", false).order("level", { ascending: false });
  check(error);
  const rows = data ?? [];
  // The main first
  return [...rows].sort((a, b) => Number(b.character_type === "Main") - Number(a.character_type === "Main")).map((c) => c.name as string);
}

async function rowsFor(user: string): Promise<{ row: Row; side: Side }[]> {
  const mine = supabaseAdmin.from(TABLE).select("*").or(`requester_id.eq.${user},crafter_id.eq.${user}`).order("updated_at", { ascending: false }).limit(100);
  const anyone = supabaseAdmin.from(TABLE).select("*").is("crafter_id", null).eq("status", "open").neq("requester_id", user).order("updated_at", { ascending: false }).limit(100);
  const [a, b] = await Promise.all([mine, anyone]);
  check(a.error);
  check(b.error);
  const out = (a.data as Row[]).map((row) => ({ row, side: (row.requester_id === user ? "requester" : "crafter") as Side }));
  for (const row of b.data as Row[]) {
    const r = recipeById(row.recipe_id);
    if (r && (await knowers(r)).some((w) => w.user === user)) out.push({ row, side: "crafter" });
  }
  return out;
}

export async function listRequests(user: string): Promise<{ me: string; requests: RequestView[]; characters: string[] }> {
  const [rows, m, characters] = await Promise.all([rowsFor(user), market(), characterNames(user)]);
  const ids = [...new Set(rows.flatMap(({ row }) => [row.requester_id, row.crafter_id ?? row.requester_id]))];
  const { data, error } = ids.length ? await supabaseAdmin.from("profiles").select("id, display_name").in("id", ids) : { data: [], error: null };
  check(error);
  const names = new Map((data ?? []).map((p) => [p.id as string, (p.display_name as string | null) || "Unknown"]));
  const requests = rows.flatMap(({ row, side }): RequestView[] => {
    const r = recipeById(row.recipe_id);
    if (!r) return [];
    const all = materials(r, m, row.times).map((x) => ({ ...x, by: (row.brings.includes(x.id) ? "requester" : "crafter") as Side }));
    return [{
      id: row.id,
      side,
      status: row.status,
      waiting: isWaitingOn(side, row.status),
      actions: actionsFor(side, row.status, !!row.crafter_id),
      removable: canRemove(side, row.status),
      recipe: describe(r, m),
      times: row.times,
      materials: all,
      cost: { requester: costOf(all.filter((x) => x.by === "requester")), crafter: costOf(all.filter((x) => x.by === "crafter")) },
      tip: Number(row.tip_copper),
      note: row.note,
      requester: { name: names.get(row.requester_id) ?? "Unknown", character: row.requester_character },
      crafter: row.crafter_id ? { name: names.get(row.crafter_id) ?? "Unknown", character: row.crafter_character } : null,
      created: row.created_at,
      updated: row.updated_at,
    }];
  });
  return { me: user, requests, characters };
}

export async function createRequest(user: string, body: Record<string, unknown>): Promise<void> {
  const r = typeof body.recipe === "number" ? recipeById(body.recipe) : null;
  if (!r) throw new Refused("That recipe isn't known here.");
  const draft = cleanDraft(body, r.reagents.map(([id]) => id));
  if ("error" in draft) throw new Refused(draft.error);
  const [who, bop, characters] = await Promise.all([knowers(r), r.item ? bindsWhenMade([r.item]) : new Set<number>(), characterNames(user)]);
  if (r.item && bop.has(r.item)) throw new Refused("That binds when it's made, so nobody can craft it for you.");
  const others = who.filter((w) => w.user !== user);
  const crafter = body.crafter == null ? null : others.find((w) => w.user === body.crafter);
  if (crafter === undefined) throw new Refused("That player doesn't know this recipe.");
  if (!others.length) throw new Refused("Nobody else here knows this recipe yet.");
  const character = characters.find((c) => c === body.character) ?? characters[0] ?? null;
  const { data: live, error: countError } = await supabaseAdmin.from(TABLE).select("id").eq("requester_id", user).in("status", LIVE).limit(MAX_LIVE);
  check(countError);
  if ((live ?? []).length >= MAX_LIVE) throw new Refused(`You already have ${MAX_LIVE} requests going. Finish or cancel one first.`);
  const { error } = await supabaseAdmin.from(TABLE).insert({
    requester_id: user,
    requester_character: character,
    crafter_id: crafter?.user ?? null,
    crafter_character: crafter?.characters[0] ?? null,
    recipe_id: r.id,
    times: draft.times,
    brings: draft.brings,
    tip_copper: draft.tip,
    note: draft.note,
  });
  check(error);
}

export async function moveRequest(user: string, id: string, action: Action): Promise<void> {
  const { data, error } = await supabaseAdmin.from(TABLE).select("*").eq("id", id).maybeSingle();
  check(error);
  const row = data as Row | null;
  const r = row && recipeById(row.recipe_id);
  // Someone with no part in it learns nothing about it
  const knows = row && r && !row.crafter_id ? (await knowers(r)).find((w) => w.user === user) : undefined;
  const side: Side | null = !row ? null : row.requester_id === user ? "requester" : row.crafter_id === user || knows ? "crafter" : null;
  if (!row || !side) throw new Refused("That request isn't there any more.");
  const to = next(action, side, row.status, !!row.crafter_id);
  if (!to) throw new Refused("That request has moved on. Refresh to see where it is.");
  const now = new Date().toISOString();
  // Only if nobody else moved it in the meantime
  let q = supabaseAdmin
    .from(TABLE)
    .update({
      status: to,
      updated_at: now,
      ...(to === "delivered" ? { delivered_at: now } : {}),
      ...(action === "accept" && !row.crafter_id ? { crafter_id: user, crafter_character: knows?.characters[0] ?? null } : {}),
    })
    .eq("id", id)
    .eq("status", row.status);
  q = row.crafter_id ? q.eq("crafter_id", row.crafter_id) : q.is("crafter_id", null);
  const { data: moved, error: moveError } = await q.select("id");
  check(moveError);
  if (!moved?.length) throw new Refused("Somebody just changed that request. Refresh to see it.");
}

// Deletes a cancelled or declined request, for both of them
export async function removeRequest(user: string, id: string): Promise<void> {
  const { data, error } = await supabaseAdmin.from(TABLE).select("requester_id, crafter_id, status").eq("id", id).maybeSingle();
  check(error);
  const side: Side | null = data?.requester_id === user ? "requester" : data?.crafter_id === user ? "crafter" : null;
  if (!data || !side) throw new Refused("That request isn't there any more.");
  if (!canRemove(side, data.status as Status)) throw new Refused("Only cancelled or declined requests can be removed.");
  const { error: gone } = await supabaseAdmin.from(TABLE).delete().eq("id", id).eq("status", data.status);
  check(gone);
}

// Requests delivered since a moment, for the weekly Competitions
export async function deliveredSince(from: number): Promise<{ crafter: string; at: number }[]> {
  const { data, error } = await supabaseAdmin.from(TABLE).select("crafter_id, delivered_at").eq("status", "delivered").gte("delivered_at", new Date(from * 1000).toISOString()).limit(1000);
  try {
    check(error);
  } catch (e) {
    if (e instanceof NotSetUp) return [];
    throw e;
  }
  return (data ?? []).flatMap((x) => (x.crafter_id ? [{ crafter: x.crafter_id as string, at: Date.parse(x.delivered_at) / 1000 }] : []));
}
