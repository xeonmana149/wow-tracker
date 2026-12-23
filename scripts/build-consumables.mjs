// Builds lib/data/consumables.json: every craftable consumable with its effect
// in Forever, from Wowhead's Forever tooltips. Run: node scripts/build-consumables.mjs
import { readFileSync, writeFileSync } from "node:fs";

const recipes = JSON.parse(readFileSync("lib/data/forever-recipes.json", "utf8")).recipes;
const GROUPS = [
  ["Flask", /^Flasks$/],
  ["Elixir", /^Elixirs$/],
  ["Food", /Food$|Cuisines|Everyday Meals|Fisherman|Drinks$/],
  ["Weapon", /^Weapon Stones$|^Wizard Oils$|^Weapon Oils$/],
  ["Potion", /^Potions$|Recovery Potions|Healing Potions|^Draughts$/],
  ["Bandage", /^Bandages$/],
];
const want = new Map();
for (const r of recipes) {
  const g = r.item && GROUPS.find(([, re]) => re.test(r.category));
  if (g) want.set(r.item, g[0]);
}
const strip = (h) => h.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").trim();
const out = [];
const failed = [];
const todo = [...want];
async function worker() {
  for (let x; (x = todo.shift()); ) {
    const [id, group] = x;
    try {
      const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`);
      if (!res.ok) { failed.push(`${id} ${res.status}`); continue; }
      const d = await res.json();
      const text = strip(d.tooltip ?? "");
      const use = [...text.matchAll(/Use: ([^\n]+)/g)].map((m) => m[1].trim()).join(" ");
      out.push({ id, name: d.name, group, level: Number(/Requires Level (\d+)/.exec(text)?.[1] ?? 0), use, bop: /Binds when picked up/.test(text) });
    } catch (e) { failed.push(`${id} ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
out.sort((a, b) => a.id - b.id);
writeFileSync("lib/data/consumables.json", JSON.stringify({ source: "Wowhead", fetched: new Date().toISOString().slice(0, 10), items: out }));
console.log(out.length, "saved;", failed.length, "failed", failed.slice(0, 10).join(", "));
