// Server-only. Reads and saves an account's gold goals (lib/goldGoals.ts).
// They're private, so they live in one small file per account in the market
// bucket (gold-goals/<user id>.json), which only this server can open.

import "server-only";
import { cleanSettings, farmRate, NO_SETTINGS, pace, wallet, type FarmRate, type GoldSettings, type Pace, type Wallet } from "./goldGoals";
import { goalActions } from "./goals";
import { getJsonOrThrow, putJson } from "./marketStore";
import { readUser } from "./marketUser";
import { iconUrlForFileId, wowIconUrl } from "./icons";
import { getMarket, itemBasics, type Market } from "./marketView";
import { supabaseAdmin } from "./supabaseAdmin";

export type Way = { how: "auction" | "craft" | "vendor"; cost: number; who: string | null };
export type ItemPrice = { id: number; name: string; color: string; icon: string | null; ways: Way[] }; // cheapest first
export type GoldLight = { settings: GoldSettings; wallet: Wallet };
export type GoldView = GoldLight & {
  chars: { name: string; money: number; since: number | null }[]; // since: an old balance's date
  items: Record<number, ItemPrice>;
  pace: Pace | null;
  farm: FarmRate | null;
  snapT: number | null;
};

export type ItemLook = { id: number; name: string; color: string; icon: string | null };

const COLUMNS = "id, name, quality_color, icon, icon_name";
type ItemRow = { id: number; name: string; quality_color: string | null; icon: number | null; icon_name: string | null };
const look = (r: ItemRow): ItemLook => ({
  id: r.id,
  name: r.name,
  color: r.quality_color ? `#${r.quality_color.replace(/^#/, "")}` : "#ffffff",
  icon: r.icon_name ? wowIconUrl(r.icon_name) : iconUrlForFileId(r.icon),
});

// Items by id: the Auction House's own details, else the site's item list,
// which has vendor gear nobody can auction
export async function itemLooks(ids: number[], m: Market | null): Promise<Map<number, ItemLook>> {
  const out = new Map(ids.filter((id) => m?.info[id]).map((id) => [id, { ...itemBasics(m!, id), id }] as [number, ItemLook]));
  const rest = ids.filter((id) => !out.has(id));
  if (rest.length) {
    const { data } = await supabaseAdmin.from("items").select(COLUMNS).in("id", rest);
    for (const r of (data ?? []) as ItemRow[]) out.set(r.id, look(r));
  }
  return out;
}

// The same two lists by name, the closest match first
export async function findItems(m: Market | null, q: string): Promise<ItemLook[]> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  let rows = supabaseAdmin.from("items").select(COLUMNS).limit(50);
  for (const w of words) rows = rows.ilike("name", `%${w.replace(/[\\%_]/g, "\\$&")}%`);
  const { data } = await rows;
  const all = new Map(((data ?? []) as ItemRow[]).map((r) => [r.id, look(r)]));
  for (const id of Object.keys(m?.info ?? {}).map(Number)) {
    const b = itemBasics(m!, id);
    if (words.every((w) => b.name.toLowerCase().includes(w))) all.set(id, { ...b, id });
  }
  return [...all.values()].sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, 12);
}

const file = (user: string) => `gold-goals/${user}.json`;
const STALE = 7 * 86400;

async function readSettings(user: string): Promise<GoldSettings> {
  const raw = await getJsonOrThrow(file(user));
  if (raw === null) return NO_SETTINGS;
  const s = cleanSettings(raw);
  // Never treat a file we can't make sense of as empty: saving would wipe it
  if (!s) throw new Error("gold goals file is damaged");
  return s;
}

async function characters(user: string) {
  const { data, error } = await supabaseAdmin.from("characters").select("name, money_copper, faction, character_type").eq("user_id", user);
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({ name: c.name as string, money: (c.money_copper as number | null) ?? 0, faction: c.faction as string | null, main: c.character_type === "Main" }));
}

const sum = (l: { money: number }[]) => l.reduce((n, c) => n + c.money, 0);

export async function goldLight(user: string): Promise<GoldLight> {
  const [settings, chars] = await Promise.all([readSettings(user), characters(user)]);
  return { settings, wallet: wallet(sum(chars), settings) };
}

export async function goldView(user: string): Promise<GoldView> {
  const [settings, chars, addon, m] = await Promise.all([readSettings(user), characters(user), readUser(user), getMarket(null).catch(() => null)]);
  const now = Math.floor(Date.now() / 1000);
  const main = chars.find((c) => c.main) ?? chars[0];
  const ids = [...new Set(settings.goals.flatMap((g) => (g.item && !g.done ? [g.item] : [])))];
  const actions = ids.length ? await goalActions(ids, main?.faction ?? null, main?.name ?? null) : {};
  const looks = await itemLooks([...new Set(settings.goals.flatMap((g) => g.item ?? []))], m);
  const items: GoldView["items"] = {};
  for (const g of settings.goals) {
    if (!g.item || items[g.item]) continue;
    const a = actions[g.item];
    const ways: Way[] = [];
    if (a?.buy) ways.push({ how: "auction", cost: a.buy, who: null });
    // Only when somebody here can really make it
    if (a?.craft?.cost && a.craft.crafters.length) ways.push({ how: "craft", cost: a.craft.cost, who: a.craft.crafters[0].character });
    if (a?.vendor?.copper && !a.vendor.tokens) ways.push({ how: "vendor", cost: a.vendor.copper, who: a.vendor.name });
    const b = looks.get(g.item) ?? { name: g.name, color: "#ffffff", icon: null };
    items[g.item] = { id: g.item, name: b.name, color: b.color, icon: b.icon, ways: ways.sort((x, y) => x.cost - y.cost) };
  }
  return {
    settings,
    wallet: wallet(sum(chars), settings),
    chars: [...chars].sort((a, b) => b.money - a.money).map((c) => {
      const seen = addon?.chars[c.name];
      return { name: c.name, money: c.money, since: seen && seen.money === c.money && seen.seen > 0 && now - seen.seen > STALE ? seen.seen : null };
    }),
    items,
    pace: addon ? pace(addon.gold, now) : null,
    farm: addon ? farmRate(addon.sessions) : null,
    snapT: m?.snapT ?? null,
  };
}

// False when the goals were changed somewhere else since they were read
export async function saveGold(user: string, next: GoldSettings): Promise<boolean> {
  const had = await readSettings(user);
  if (had.rev !== next.rev) return false;
  await putJson(file(user), { ...next, rev: had.rev + 1 });
  return true;
}
