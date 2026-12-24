// Wowhead's current Pre-BiS and BiS lists for the specs we play (2026-12-24)
// -> lib/data/guide-lists.json. Wowhead blocks scripted page reads, so the
// ranking tables were read in a browser into scripts/data/wowhead-list-ranks.json
// (rank:item ids, best first). Names and icons come from Wowhead's tooltips.
// Fury's guide has one ranking per slot, so its Pre-BiS list is that ranking
// without the raid drops (`raid`).
//   node scripts/import-guide-lists.mjs
import fs from "node:fs";
const at = (p) => new URL(p, import.meta.url);
const src = JSON.parse(fs.readFileSync(at("./data/wowhead-list-ranks.json"), "utf8"));
const cacheFile = at("../output/wowhead-item-cache.json");
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {};
const parse = (s) => s.split(";").flatMap((r) => { const i = r.lastIndexOf(":"); return r.slice(i + 1).split(",").map((id) => ({ id: Number(id), note: r.slice(0, i) })); });

const ids = new Set(Object.values(src).flatMap((g) => [g.bis, g.prebis ?? {}].flatMap((k) => Object.values(k).flatMap(parse).map((x) => x.id))));
const need = [...ids].filter((id) => cache[id]?.q === undefined);
for (let i = 0; i < need.length; i += 8)
  await Promise.all(need.slice(i, i + 8).map(async (id) => {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`);
    if (!res.ok) return;
    const j = await res.json();
    cache[id] = { n: j.name ?? null, i: typeof j.icon === "string" && /^[a-z0-9_]+$/i.test(j.icon) ? j.icon.toLowerCase() : null, q: j.quality ?? 1 };
  }));
fs.writeFileSync(cacheFile, JSON.stringify(cache));

const COLORS = ["#9d9d9d", "#ffffff", "#1eff00", "#0070dd", "#a335ee", "#ff8000"];
const out = {};
for (const [key, g] of Object.entries(src)) {
  const build = (table, skip = new Set()) => Object.entries(table).flatMap(([slot, s]) => {
    const list = parse(s).filter((x) => !skip.has(x.id)).map((x) => ({ id: x.id, name: cache[x.id]?.n ?? `Item ${x.id}`, icon: cache[x.id]?.i ?? null, color: COLORS[cache[x.id]?.q ?? 1], note: x.note }))
      // Never the pick: everyone here is Horde
      .sort((a, b) => Number(/Alliance/.test(a.note)) - Number(/Alliance/.test(b.note)));
    if (slot === "Ring" || slot === "Trinket") return [0, 1].flatMap((n) => (list[n] ? [{ slot: `${slot} ${n + 1}`, pick: list[n], alts: list.slice(2) }] : []));
    return [{ slot, pick: list[0], alts: list.slice(1) }];
  });
  const prebis = build(g.prebis ?? g.bis, new Set(g.prebis ? [] : g.raid));
  // One weapon can't be in both hands
  const main = prebis.find((s) => s.slot === "Main Hand"), off = prebis.find((s) => s.slot === "Off Hand");
  if (off && off.pick.id === main.pick.id) { off.pick = off.alts[0]; off.alts = off.alts.slice(1); }
  out[key] = { cls: g.cls, name: g.name, url: g.url, updated: g.updated, derived: !g.prebis, prebis, bis: build(g.bis) };
}
fs.writeFileSync(at("../lib/data/guide-lists.json"), JSON.stringify(out) + "\n");
for (const [k, g] of Object.entries(out)) for (const l of ["prebis", "bis"]) console.log(k, l, g[l].map((s) => `${s.slot}: ${s.pick.name}`).join("; "));
console.log("no name:", [...ids].filter((id) => !cache[id]?.n).join(",") || "none", "of", ids.size);
