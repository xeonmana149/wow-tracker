// Wowhead's WoW Forever pre-raid BiS sets for every spec (2026-12-08, "make a
// pre-built bis from wowhead ret paladin for wow forever", then "do it for all
// specs") -> lib/data/wowhead-bis.json.
//
// Wowhead blocks scripted page fetches, so each guide was read in a browser
// into scripts/data/wowhead-bis-guides.json: the page's tabs, gear-planner
// links and tables in order, and the items of every linked gear-planner set.
// This script turns that into pre-built sets:
//   - each gear-planner set of a guide is a set, named by the guide's tabs
//     ("6-set Soulforge", "Budget", ...); a guide without one gets a set made
//     of the top pick of each of its ranking tables
//   - each slot's alternatives are that slot's ranking table, ranks as notes
// and adds every item's name and icon from Wowhead's Forever tooltip data
// (cached in output/wowhead-item-cache.json).
//
//   node scripts/import-wowhead-bis.mjs
// then add any item the site hasn't got:
//   npx tsx scripts/refresh-items-wowhead.mts --add-bis

import fs from "node:fs";

const src = JSON.parse(fs.readFileSync(new URL("./data/wowhead-bis-guides.json", import.meta.url), "utf8"));

// The gear card's slots (GEAR_SLOTS, lib/bisSlots.ts)
const ORDER = ["Head", "Neck", "Shoulders", "Back", "Chest", "Wrists", "Hands", "Waist", "Legs", "Feet", "Ring 1", "Ring 2", "Trinket 1", "Trinket 2", "Main Hand", "Off Hand", "Ranged / Relic"];
// Gear planner slot ids
const PLANNER = { 1: "Head", 2: "Neck", 3: "Shoulders", 5: "Chest", 6: "Waist", 7: "Legs", 8: "Feet", 9: "Wrists", 10: "Hands", 11: "Ring 1", 12: "Ring 2", 13: "Trinket 1", 14: "Trinket 2", 15: "Back", 16: "Main Hand", 17: "Off Hand", 18: "Ranged / Relic" };
// The slot names of the guides' own set tables
const TABLE_SLOT = { Wrist: "Wrists", Ranged: "Ranged / Relic" };
// A ranking table's heading -> the kind of slot it ranks
function kindOf(heading) {
  const h = heading.toLowerCase();
  if (/head/.test(h)) return "Head";
  if (/neck/.test(h)) return "Neck";
  if (/shoulder/.test(h)) return "Shoulders";
  if (/back|cloak/.test(h)) return "Back";
  if (/chest/.test(h)) return "Chest";
  if (/wrist/.test(h)) return "Wrists";
  if (/hand armor|gloves/.test(h)) return "Hands";
  if (/waist|belt/.test(h)) return "Waist";
  if (/leg/.test(h)) return "Legs";
  if (/feet|boots/.test(h)) return "Feet";
  if (/ring/.test(h)) return "Ring";
  if (/trinket/.test(h)) return "Trinket";
  if (/off-?\s?hand|offhand|shield/.test(h)) return "Off Hand";
  if (/two-handed/.test(h)) return "Two-Hand";
  if (/one-handed|main-hand|weapons?$/.test(h) && !/ranged/.test(h)) return "Main Hand";
  if (/ranged|wand|idol|libram|relic|totem/.test(h)) return "Ranged / Relic";
  return null;
}
const kindOfSlot = (slot) => slot.replace(/ [12]$/, "");
const SPEC_CLASS = (key) => key.split("-").find((w) => ["druid", "hunter", "mage", "paladin", "priest", "rogue", "shaman", "warlock", "warrior"].includes(w));
const title = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());
function specName(key) {
  if (key === "feral-druid-dps") return "Feral DPS";
  if (key === "feral-druid-tank") return "Feral Tank";
  return title(key.slice(0, key.lastIndexOf("-")).replace(/-/g, " "));
}
const GENERIC_TABS = /^(gear|talents|legacy|enchants|general dps|target or zone specific dps)$/i;

function parseGuide(key, g) {
  const tabs = [];
  const sets = []; // { slots: {slot: id} | null, planner: index | null }
  const ranks = {}; // kind -> [[rank, [ids]]]
  let plannerIdx = 0;
  let firstSetSeen = false;
  for (const e of g.o) {
    const [type, ...rest] = e.split("|");
    if (type === "T") {
      if (!firstSetSeen && !GENERIC_TABS.test(rest[0])) tabs.push(rest[0]);
      continue;
    }
    if (type === "P") {
      firstSetSeen = true;
      const p = src.planners[`${key}#${plannerIdx++}`];
      const slots = {};
      for (const pair of (p ?? "").split(",")) {
        const [sid, id] = pair.split("=").map(Number);
        if (PLANNER[sid] && id) slots[PLANNER[sid]] ??= id;
      }
      sets.push({ slots: Object.keys(slots).length >= 8 ? slots : null });
      continue;
    }
    if (type !== "X") continue;
    // "Best in Slot Weapons for Survival Hunter in WoW: Forever" -> "Weapons"
    const heading = rest.slice(0, -1).join("|").replace(/^Best in Slot /i, "").replace(/ for .*$/, "");
    const rows = rest[rest.length - 1].split(";").map((r) => {
      const i = r.lastIndexOf(":");
      return [r.slice(0, i).trim(), r.slice(i + 1).split(",").map(Number).filter(Boolean)];
    });
    // A set shown as a table: "Head:id;Neck:id;..."
    if (rows.some(([r]) => r === "Head") && rows.some(([r]) => r === "Neck")) {
      if (rows.length < 8) continue; // its enchants
      firstSetSeen = true;
      const slots = {};
      for (const [r, ids] of rows) slots[TABLE_SLOT[r] ?? r] ??= ids[0];
      const last = sets[sets.length - 1];
      if (last && !last.slots && !last.filled) {
        last.slots = slots;
        last.filled = true;
      } else if (last && last.filled === undefined && last.slots) {
        // the planner already gave this set; the table repeats it
        last.filled = true;
      } else sets.push({ slots, filled: true });
      continue;
    }
    const kind = kindOf(heading);
    if (!kind) continue;
    const list = (ranks[kind] ??= []);
    for (const [rank, ids] of rows) {
      if (/STICKY|^\d+$/.test(rank) || !ids.length) continue;
      list.push([rank.replace(/^(BiS|BIS|Great|Good)(?=[A-Z])/, "$1 - ").replace(/\bBIS\b/g, "BiS"), ids]);
    }
  }
  const real = sets.filter((s) => s.slots);
  // No set: the top of each ranking table
  if (!real.length) {
    const slots = {};
    const top = (kind, n = 0) => ranks[kind]?.flatMap(([, ids]) => ids)[n];
    for (const k of ["Head", "Neck", "Shoulders", "Back", "Chest", "Wrists", "Hands", "Waist", "Legs", "Feet"]) if (top(k)) slots[k] = top(k);
    for (const k of ["Ring", "Trinket"]) {
      if (top(k)) slots[`${k} 1`] = top(k);
      if (top(k, 1)) slots[`${k} 2`] = top(k, 1);
    }
    if (ranks["Off Hand"] && top("Main Hand")) {
      slots["Main Hand"] = top("Main Hand");
      slots["Off Hand"] = top("Off Hand");
    } else if (top("Two-Hand") || top("Main Hand")) slots["Main Hand"] = top("Two-Hand") ?? top("Main Hand");
    if (top("Ranged / Relic")) slots["Ranged / Relic"] = top("Ranged / Relic");
    real.push({ slots });
  }
  const names = tabs.length >= real.length && real.length > 1 ? tabs.slice(0, real.length) : real.map((_, i) => (real.length > 1 ? `Set ${i + 1}` : null));
  return { tabs, sets: real.map((s, i) => ({ name: names[i], slots: s.slots })), ranks };
}

// Names and icons from Wowhead's Forever tooltips
const cacheFile = new URL("../output/wowhead-item-cache.json", import.meta.url);
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {};
async function info(id) {
  if (cache[id]) return cache[id];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`);
      if (res.status === 404) break;
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      return (cache[id] = { n: j.name ?? null, i: typeof j.icon === "string" && /^[a-z0-9_]+$/i.test(j.icon) ? j.icon.toLowerCase() : null });
    } catch {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  return (cache[id] = { n: null, i: null });
}

const parsed = Object.fromEntries(Object.entries(src.guides).map(([k, g]) => [k, parseGuide(k, g)]));
const ids = new Set();
for (const p of Object.values(parsed)) {
  for (const s of p.sets) Object.values(s.slots).forEach((id) => ids.add(id));
  for (const list of Object.values(p.ranks)) for (const [, rowIds] of list) rowIds.forEach((id) => ids.add(id));
}
const list = [...ids];
for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(info));
fs.mkdirSync(new URL("../output/", import.meta.url), { recursive: true });
fs.writeFileSync(cacheFile, JSON.stringify(cache));

const out = { source: "Wowhead", fetched: src.fetched, sets: {} };
const problems = [];
for (const [key, p] of Object.entries(parsed)) {
  const cls = title(SPEC_CLASS(key));
  p.sets.forEach((set, n) => {
    const item = (id, note) => ({ id, name: cache[id]?.n ?? `Item ${id}`, icon: cache[id]?.i ?? null, ...(note ? { note } : {}) });
    const slots = Object.entries(set.slots)
      .filter(([slot]) => ORDER.includes(slot))
      .sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]))
      .map(([slot, pickId]) => {
        let kind = kindOfSlot(slot);
        // an off hand with no table of its own is in the weapons table
        let rows = p.ranks[kind] ?? (kind === "Off Hand" ? p.ranks["Main Hand"] : null) ?? [];
        // a two-hander in the main hand is ranked in the Two-Hand table
        if (kind === "Main Hand" && !rows.some(([, r]) => r.includes(pickId)) && p.ranks["Two-Hand"]) rows = p.ranks["Two-Hand"];
        if (kind === "Main Hand" && p.ranks["Two-Hand"] && rows === p.ranks["Main Hand"] && !set.slots["Off Hand"]) rows = [...rows, ...p.ranks["Two-Hand"]];
        const rankOf = new Map();
        for (const [rank, r] of rows) for (const id of r) if (!rankOf.has(id)) rankOf.set(id, rank);
        const taken = new Set(Object.entries(set.slots).filter(([s]) => s !== slot && kindOfSlot(s) === kind).map(([, id]) => id));
        const alts = [...rankOf.keys()].filter((id) => id !== pickId && !taken.has(id)).map((id) => item(id, rankOf.get(id)));
        if (!cache[pickId]?.n) problems.push(`${key} ${slot}: no name for ${pickId}`);
        return { slot, pick: item(pickId, rankOf.get(pickId) ?? null), alts };
      });
    const name = set.name ? `${specName(key)} (${set.name})` : specName(key);
    out.sets[`${key}-${n + 1}`] = { cls, name, url: src.guides[key].url, slots };
  });
}

fs.writeFileSync(new URL("../lib/data/wowhead-bis.json", import.meta.url), JSON.stringify(out) + "\n");
const nameless = list.filter((id) => !cache[id]?.n);
console.log(`${Object.keys(out.sets).length} sets from ${Object.keys(parsed).length} guides, ${list.length} items (${nameless.length} unknown to Wowhead${nameless.length ? ": " + nameless.join(", ") : ""})`);
for (const [k, s] of Object.entries(out.sets)) console.log(`  ${k.padEnd(26)} ${s.cls.padEnd(8)} ${s.name.padEnd(46)} ${s.slots.length} slots`);
if (problems.length) console.log("Problems:\n  " + problems.join("\n  "));
