// Where gear comes from, for the Pre-BiS card (2026-12-08, "links to
// wowhead, source, drop chance"): writes lib/data/item-sources.json from
// the ForeverUI knowledge base's item_sources.json
// (addon/ForeverUI/data/forever-kb, gBlaku/wow-forever-kb). Its loot and
// drop chances come from the vmangos Classic database, so they're Classic's
// rates, not ones seen on Forever; quests and vendors are Questie's Forever
// data.
//
//   node scripts/build-item-sources.mjs
//
// Only equippable items, and each item's 5 likeliest sources (world drops
// can list hundreds of mobs) plus how many there are in all.
//
// Output: { "<item id>": { n: total sources, s: [[kind, source id, name,
// zone, chance %|null, ("A"|"H" for a one-faction quest)]] } }, kind d=drop q=quest v=vendor o=object
// c=crafted x=container.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KB = path.join(ROOT, "addon", "ForeverUI", "data", "forever-kb");
const read = (f) => JSON.parse(fs.readFileSync(path.join(KB, f), "utf8"));

const KIND = { drop: "d", quest: "q", vendor: "v", object: "o", crafted: "c", container: "x" };
// inventory types that aren't gear: none, shirt, bag, tabard, ammo, quiver
const NOT_GEAR = new Set([0, 4, 18, 19, 24, 27]);

const gear = new Set(read("items.json").filter((i) => !NOT_GEAR.has(i.inventory_type)).map((i) => i.id));
const byItem = new Map();
for (const r of read("item_sources.json")) {
  if (!gear.has(r.item_id) || !KIND[r.kind]) continue;
  if (!byItem.has(r.item_id)) byItem.set(r.item_id, []);
  byItem.get(r.item_id).push(r);
}

const out = {};
for (const [id, list] of [...byItem.entries()].sort((a, b) => a[0] - b[0])) {
  // Sure sources (quests, vendors, crafting: no chance) first, then by chance
  list.sort((a, b) => (b.chance ?? 101) - (a.chance ?? 101));
  out[id] = {
    n: list.length,
    s: list.slice(0, 5).map((r) => {
      const row = [KIND[r.kind], r.source_id, r.name, r.zone ?? "", r.chance ?? null];
      // A quest only one faction can do
      if (r.extra === "Horde" || r.extra === "Alliance") row.push(r.extra[0]);
      return row;
    }),
  };
}
fs.mkdirSync(path.join(ROOT, "lib", "data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "lib", "data", "item-sources.json"), JSON.stringify(out));
console.log(`Wrote sources for ${Object.keys(out).length} items to lib/data/item-sources.json`);
