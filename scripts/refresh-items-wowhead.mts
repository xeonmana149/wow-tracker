// Brings every item the site hasn't seen in game up to date with WoW Forever
// (2026-12-08, "do a big pass on wowhead and make sure all item ... info is
// current"). Most rows came from Blizzard's frozen classic database
// (source "classic_api"), which doesn't know Forever's rebalances - Eye of
// Rend there is +13 Str +7 Sta, in Forever it's +15 Str +17 Sta with hit
// and crit. Blizzard's Forever namespace only has Forever's new items, so
// this reads Wowhead's Forever tooltips instead, turns each into the same
// lines the addon scans in game, and fills the row from them with the
// site's own tooltip parser.
//
// Rows a player's addon has scanned (verified) are never touched: that's
// the game itself. Refreshed rows get source "wowhead".
//
//   npx tsx scripts/refresh-items-wowhead.mts --dry-run   report changes, write nothing
//   npx tsx scripts/refresh-items-wowhead.mts             write them
//   ... --limit 200 / --from-id 12000                      a slice
//
// Writes a report to output/wowhead-item-refresh.json.

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseLiveTooltip } from "../lib/items";
import { tooltipLines } from "../lib/wowheadTooltip";

const ROOT = process.cwd();
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? Number(args[i + 1]) : undefined;
};
const limit = arg("--limit");
const fromId = arg("--from-id") ?? 0;
const CONCURRENCY = 4;
// items.source only allows "wowhead" after sql/items-source-wowhead.sql;
// until then the rows are refreshed without it, and --mark-source later
// marks every row a pass updated (output/wowhead-item-refresh.json)
const markSource = args.includes("--with-source");


const env = Object.fromEntries(
  fs
    .readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")])
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// --add-bis: adds the items of lib/data/wowhead-bis.json the table hasn't
// got (2026-12-08: picking a Wowhead pre-built set failed on
// character_prebis_item_id_fkey for Forever's new items), filled from
// their Wowhead Forever tooltips like a refresh
const addBis = args.includes("--add-bis");

if (args.includes("--mark-source")) {
  const done = JSON.parse(fs.readFileSync(path.join(process.cwd(), "output", "wowhead-item-refresh.json"), "utf8")) as { updated?: number[] };
  const ids = done.updated ?? [];
  for (let i = 0; i < ids.length; i += 500) {
    const { error } = await db
      .from("items")
      .update({ source: "wowhead" })
      .in("id", ids.slice(i, i + 500))
      .eq("verified", false);
    if (error) throw new Error(error.message);
  }
  console.log(`Marked ${ids.length} rows as source "wowhead"`);
  process.exit(0);
}

const QUALITIES = ["POOR", "COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];
const COLORS: Record<string, string> = { POOR: "9d9d9d", COMMON: "ffffff", UNCOMMON: "1eff00", RARE: "0070dd", EPIC: "a335ee", LEGENDARY: "ff8000" };
const SLOT_TYPES: Record<string, string> = {
  Head: "HEAD", Neck: "NECK", Shoulder: "SHOULDER", Back: "CLOAK", Chest: "CHEST", Wrist: "WRIST", Hands: "HAND",
  Waist: "WAIST", Legs: "LEGS", Feet: "FEET", Finger: "FINGER", Trinket: "TRINKET", "One-Hand": "WEAPON",
  "Two-Hand": "TWOHWEAPON", "Main Hand": "WEAPONMAINHAND", "Off Hand": "WEAPONOFFHAND", "Held In Off-hand": "HOLDABLE",
  Ranged: "RANGED", Thrown: "THROWN", Relic: "RELIC", Shirt: "BODY", Tabard: "TABARD",
};
const SLOT_NAMES = Object.keys(SLOT_TYPES);

type Wh = { name?: string; quality?: number; icon?: string; tooltip?: string };

async function wowhead(id: number): Promise<Wh | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, {
        headers: { "user-agent": "Mozilla/5.0 (WoW Forever Tracker item refresh)" },
      });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) return null;
      const j = (await res.json()) as Wh;
      return j?.name && j.tooltip ? j : null;
    } catch {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return null;
}

type Row = {
  id: number;
  name: string;
  quality: string | null;
  level: number | null;
  required_level: number | null;
  armor: number | null;
  stats: { type: string; value: number }[] | null;
  spell_lines: string[] | null;
  binding: string | null;
  inventory_type: string | null;
  icon_name: string | null;
  icon: number | null;
  damage_min: number | null;
  damage_max: number | null;
};

function updateFor(row: Row, wh: Wh) {
  const { lines, itemLevel } = tooltipLines(wh.tooltip!);
  const parsed = parseLiveTooltip(lines);
  const quality = QUALITIES[wh.quality ?? -1] ?? null;
  const update: Record<string, unknown> = {
    name: wh.name,
    tooltip: [wh.name!, ...lines.filter((l) => l !== wh.name)],
    // source "wowhead" once sql/items-source-wowhead.sql has been run
    ...(markSource ? { source: "wowhead" } : {}),
    required_level: parsed.required_level ?? null,
    required_level_scanned: true,
    stats: parsed.stats ?? null,
    armor: parsed.armor ?? null,
    spell_lines: lines.filter((l) => /^(Equip|Use|Chance on hit):/.test(l)),
    binding: lines.find((l) => /^Binds /.test(l)) ?? null,
  };
  if ((update.spell_lines as string[]).length === 0) update.spell_lines = null;
  if (quality) {
    update.quality = quality;
    update.quality_color = COLORS[quality];
  }
  if (itemLevel) update.level = itemLevel;
  if (parsed.damage_min != null) {
    update.damage_min = parsed.damage_min;
    update.damage_max = parsed.damage_max;
    update.weapon_speed = parsed.weapon_speed;
    const dps = lines.map((l) => l.match(/^\(([\d.]+) damage per second\)$/)).find(Boolean);
    if (dps) update.weapon_dps = Number(dps[1]);
  }
  if (parsed.sell_price != null) update.sell_price = parsed.sell_price;
  const dur = lines.map((l) => l.match(/^Durability \d+ \/ (\d+)$/)).find(Boolean);
  if (dur) update.durability = Number(dur[1]);
  if (!row.inventory_type) {
    const slotLine = lines.find((l) => SLOT_NAMES.includes(l.split("  ")[0]));
    if (slotLine) update.inventory_type = SLOT_TYPES[slotLine.split("  ")[0]];
  }
  if (row.icon == null && !row.icon_name && wh.icon) update.icon_name = wh.icon.toLowerCase();
  return update;
}

// What changed that a player would notice
function diff(row: Row, u: Record<string, unknown>): string[] {
  const out: string[] = [];
  const stats = (v: unknown) =>
    JSON.stringify(((v as Row["stats"]) ?? []).map((s) => `${s.value} ${s.type}`).sort());
  if (u.name !== row.name) out.push(`name ${row.name} -> ${u.name}`);
  if (u.quality && u.quality !== row.quality) out.push(`quality ${row.quality} -> ${u.quality}`);
  if (stats(u.stats) !== stats(row.stats)) out.push(`stats ${stats(row.stats)} -> ${stats(u.stats)}`);
  if ((u.armor ?? null) !== row.armor && !(u.armor == null && row.armor === 0)) out.push(`armor ${row.armor} -> ${u.armor}`);
  if ((u.required_level ?? null) !== row.required_level && !(u.required_level == null && row.required_level === 0)) out.push(`req ${row.required_level} -> ${u.required_level}`);
  if (u.level != null && u.level !== row.level) out.push(`ilvl ${row.level} -> ${u.level}`);
  if (u.damage_min != null && (u.damage_min !== row.damage_min || u.damage_max !== row.damage_max))
    out.push(`damage ${row.damage_min}-${row.damage_max} -> ${u.damage_min}-${u.damage_max}`);
  if (JSON.stringify(u.spell_lines ?? []) !== JSON.stringify(row.spell_lines ?? [])) out.push("effects");
  return out;
}

if (addBis) {
  // and lib/data/wcl-bis.json's (the top raiders' sets, 2026-12-10)
  type BisFile = { sets: Record<string, { slots: { pick: { id: number }; alts: { id: number }[] }[] }> };
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "lib", "data", f), "utf8")) as BisFile;
  // and lib/data/guide-lists.json's (Wowhead's Pre-BiS and BiS lists, 2026-12-24)
  const guides = JSON.parse(fs.readFileSync(path.join(ROOT, "lib", "data", "guide-lists.json"), "utf8")) as unknown;
  const guideIds: number[] = [];
  JSON.stringify(guides, (key, v) => {
    if (key === "pick" && v) guideIds.push(v.id);
    if (key === "alts") guideIds.push(...(v as { id: number }[]).map((a) => a.id));
    return v;
  });
  const ids = [
    ...new Set([
      ...guideIds,
      ...[read("wowhead-bis.json"), read("wcl-bis.json")].flatMap((bis) =>
        Object.values(bis.sets).flatMap((s) => s.slots.flatMap((sl) => [sl.pick.id, ...sl.alts.map((a) => a.id)]))
      ),
    ]),
  ];
  const have = new Set<number>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("items").select("id").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) have.add(r.id);
  }
  const missing = ids.filter((id) => !have.has(id));
  console.log(`${ids.length} set items, ${missing.length} not in the table${dryRun ? " (dry run)" : ""}`);
  const failed: string[] = [];
  for (const id of missing) {
    const wh = await wowhead(id);
    if (!wh) {
      failed.push(`${id}: not on Wowhead`);
      continue;
    }
    const empty = { id, name: wh.name!, quality: null, level: null, required_level: null, armor: null, stats: null, spell_lines: null, binding: null, inventory_type: null, icon_name: null, icon: null, damage_min: null, damage_max: null } as Row;
    const row: Record<string, unknown> = { id, ...updateFor(empty, wh), source: "wowhead", verified: false };
    if (dryRun) {
      console.log(`would add ${id} ${wh.name} (${row.inventory_type ?? "?"}, ilvl ${row.level ?? "?"}, ${row.quality}, ${((row.stats as unknown[]) ?? []).length} stats, ${((row.spell_lines as unknown[]) ?? []).length} effects, armor ${row.armor}, dmg ${row.damage_min ?? "-"}, icon ${row.icon_name})`);
      continue;
    }
    const { error } = await db.from("items").insert(row);
    if (error) failed.push(`${id} ${wh.name}: ${error.message}`);
    else console.log(`added ${id} ${wh.name}`);
    await new Promise((r) => setTimeout(r, 150));
  }
  if (failed.length) console.log(`Not added:\n  ${failed.join("\n  ")}`);
  process.exit(failed.length ? 1 : 0);
}

// Everything visible that no addon has scanned, in id order
const rows: Row[] = [];
for (let after = fromId - 1; ; ) {
  const { data, error } = await db
    .from("items")
    .select("id, name, quality, level, required_level, armor, stats, spell_lines, binding, inventory_type, icon_name, icon, damage_min, damage_max")
    .eq("hidden", false)
    .eq("verified", false)
    .gt("id", after)
    .order("id")
    .limit(1000);
  if (error) throw new Error(error.message);
  if (!data?.length) break;
  rows.push(...(data as Row[]));
  after = data[data.length - 1].id;
  if (limit && rows.length >= limit) break;
}
const todo = limit ? rows.slice(0, limit) : rows;
// The rows as they were, so a bad pass can be put back
if (!dryRun) {
  fs.mkdirSync(path.join(ROOT, "output"), { recursive: true });
  const file = path.join(ROOT, "output", `items-backup-before-wowhead-${new Date().toISOString().slice(0, 10)}.json`);
  if (fs.existsSync(file)) {
    console.log(`Keeping the backup already at ${path.relative(ROOT, file)}`);
  } else {
    const backup: unknown[] = [];
    for (let i = 0; i < todo.length; i += 100) {
      const { data, error } = await db.from("items").select("*").in("id", todo.slice(i, i + 100).map((r) => r.id));
      if (error) throw new Error(error.message);
      backup.push(...(data ?? []));
    }
    fs.writeFileSync(file, JSON.stringify(backup));
    console.log(`Backed up ${backup.length} rows to ${path.relative(ROOT, file)}`);
  }
}
console.log(`${todo.length} items to check${dryRun ? " (dry run)" : ""}`);

const report = { dryRun, updated: [] as number[], checked: 0, notOnWowhead: [] as number[], unchanged: 0, changed: [] as { id: number; name: string; changes: string[] }[], errors: [] as string[] };
let next = 0;
const started = Date.now();
async function worker() {
  while (next < todo.length) {
    const row = todo[next++];
    const wh = await wowhead(row.id);
    report.checked++;
    if (!wh) {
      report.notOnWowhead.push(row.id);
    } else {
      const u = updateFor(row, wh);
      const changes = diff(row, u);
      if (changes.length) report.changed.push({ id: row.id, name: row.name, changes });
      else report.unchanged++;
      if (!dryRun) {
        const { error } = await db.from("items").update(u).eq("id", row.id).eq("verified", false);
        if (error) report.errors.push(`${row.id}: ${error.message}`);
        else report.updated.push(row.id);
      }
    }
    if (report.errors.length >= 25 && report.updated.length === 0) {
      console.error(`Stopping: every write fails (${report.errors[0]})`);
      process.exit(1);
    }
    if (report.checked % 250 === 0) {
      const rate = report.checked / ((Date.now() - started) / 1000);
      console.log(
        `${report.checked}/${todo.length} · ${report.changed.length} changed · ${report.notOnWowhead.length} not on Wowhead · ${report.errors.length} errors · ~${Math.round((todo.length - report.checked) / rate / 60)} min left`
      );
    }
    await new Promise((r) => setTimeout(r, 120));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

fs.mkdirSync(path.join(ROOT, "output"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "output", "wowhead-item-refresh.json"), JSON.stringify(report, null, 1));
console.log(
  `Done: ${report.checked} checked, ${report.changed.length} changed, ${report.unchanged} already right, ${report.notOnWowhead.length} not on Wowhead, ${report.errors.length} errors${report.errors.length ? ` (first: ${report.errors[0]})` : ""}`
);
