// Pulls the level-60 pre-BiS list for every spec from classicwowforever.com
// (2026-12-08, "hook this list up as a base for pre bis too") into
// lib/bisLists.json, which the profile's Pre-BiS card shows for the
// character's class and main spec. Run it again whenever the site's lists
// change:
//
//   node scripts/import-bis-lists.mjs
//
// It then adds any list item the site's items table doesn't have yet
// (Forever's own items, mostly), from Wowhead's Forever tooltip data, so a
// pre-built set can be put on a character's Pre-BiS list in full. Those
// rows are unverified, like any item the site hasn't seen in game.
//
// Each spec page shows a paper doll: one "armory-slot" link per slot (the
// pick) followed by an "bdl-alts" list of the next best items.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://classicwowforever.com";
const UA = "Mozilla/5.0 (WoW Forever Tracker BiS import)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) =>
  s
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[\u2068\u2069]/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
};
const iconName = (html) => {
  const m = html.match(/icons\/(?:large|medium|small)\/([a-z0-9_]+)\.jpg/i);
  return m ? m[1].toLowerCase() : null;
};

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

function parseSpec(html) {
  const slots = [];
  const parts = html.split('<div class="armory-slotwrap"').slice(1);
  for (const raw of parts) {
    // The block runs until the next slot; cut it at the doll's end too
    const block = raw.split('class="armory-dollcenter')[0];
    const pickTag = block.match(/<a [^>]*class="armory-slot"[^>]*>/);
    if (!pickTag) continue;
    const id = Number(attr(pickTag[0], "data-game-item"));
    const label = attr(pickTag[0], "aria-label") ?? "";
    const slot = clean(label.split(":")[0]);
    const name = clean((block.match(/<span class="armory-slot-name">(.*?)<\/span>/) ?? [])[1] ?? label.split(":")[1] ?? "");
    const color = ((attr(pickTag[0], "style") ?? "").match(/--q:\s*(#[0-9a-f]{3,8})/i) ?? [])[1] ?? null;
    const pickHtml = block.slice(block.indexOf(pickTag[0]), block.indexOf("</a>", block.indexOf(pickTag[0])));
    const alts = [];
    const altRe = /<a [^>]*class="bdl-alt"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = altRe.exec(block))) {
      const tag = m[0].slice(0, m[0].indexOf(">") + 1);
      const altId = Number(attr(tag, "data-game-item"));
      const nameHtml = (m[1].match(/<span class="bdl-alt-name">([\s\S]*?)<\/span><\/span>|<span class="bdl-alt-name">([\s\S]*?)<\/span>/) ?? []);
      const inner = nameHtml[1] ?? nameHtml[2] ?? "";
      const altName = clean((inner.match(/<span>(.*?)<\/span>/) ?? [])[1] ?? inner);
      const note = clean((inner.match(/<small>(.*?)<\/small>/) ?? [])[1] ?? "") || undefined;
      if (altId) alts.push({ id: altId, name: altName, icon: iconName(m[1]), ...(note ? { note } : {}) });
    }
    if (id && slot) slots.push({ slot, id, name, icon: iconName(pickHtml), color, alts });
  }
  return slots;
}

// The "Every place" list: where each item on the page comes from (a
// dungeon, zone or profession), by item name. Used as an item's source on
// the Pre-BiS card when the sources dataset doesn't have it (Forever's own
// items, mostly).
function parsePlaces(html, slots) {
  const ids = new Map();
  for (const s of slots) for (const i of [s, ...s.alts]) ids.set(i.name.toLowerCase(), i.id);
  const out = {};
  const list = html.split('class="bdl-places"')[1]?.split("</ul>")[0] ?? "";
  for (const li of list.split("<li>").slice(1)) {
    const place = clean((li.match(/<span class="bdl-place-name">([\s\S]*?)<\/span>/) ?? [])[1] ?? "");
    for (const m of li.matchAll(/<button [^>]*class="bdl-have"[^>]*>/g)) {
      const id = ids.get(clean(attr(m[0], "title") ?? "").toLowerCase());
      if (id && place) out[id] = place;
    }
  }
  return out;
}

const index = await get(`${BASE}/bis-list/`);
const links = [...new Set([...index.matchAll(/href="(?:https:\/\/classicwowforever\.com)?(\/bis-list\/([a-z-]+)\/)"/g)].map((m) => m[1]))];
const specs = {};
const places = {};
for (const link of links) {
  const key = link.split("/")[2];
  const html = await get(BASE + link);
  const title = clean((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) ?? [])[1] ?? key);
  const slots = parseSpec(html);
  Object.assign(places, parsePlaces(html, slots));
  console.log(`${key}: ${slots.length} slots`);
  if (slots.length) specs[key] = { title, url: BASE + link, slots };
  await sleep(400);
}

const out = { source: `${BASE}/bis-list/`, fetched: new Date().toISOString().slice(0, 10), specs, places };
fs.writeFileSync(path.join(ROOT, "lib", "bisLists.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`Wrote ${Object.keys(specs).length} specs to lib/bisLists.json`);

// ---- items the database doesn't have yet ----
const { createClient } = await import("@supabase/supabase-js");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")])
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const wanted = new Map();
for (const spec of Object.values(specs))
  for (const s of spec.slots) for (const i of [s, ...s.alts]) if (!wanted.has(i.id)) wanted.set(i.id, i);
const ids = [...wanted.keys()];
const have = new Set();
for (let i = 0; i < ids.length; i += 200) {
  const { data, error } = await db.from("items").select("id").in("id", ids.slice(i, i + 200));
  if (error) throw new Error(error.message);
  for (const r of data ?? []) have.add(r.id);
}
const missing = ids.filter((id) => !have.has(id));
console.log(`${missing.length} list items missing from the items table`);

const QUALITIES = ["POOR", "COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY"];
const COLORS = { POOR: "9d9d9d", COMMON: "ffffff", UNCOMMON: "1eff00", RARE: "0070dd", EPIC: "a335ee", LEGENDARY: "ff8000" };
const SLOT_TYPES = {
  Head: "HEAD", Neck: "NECK", Shoulder: "SHOULDER", Back: "CLOAK", Chest: "CHEST", Wrist: "WRIST", Hands: "HAND",
  Waist: "WAIST", Legs: "LEGS", Feet: "FEET", Finger: "FINGER", Trinket: "TRINKET", "One-Hand": "WEAPON",
  "Two-Hand": "TWOHWEAPON", "Main Hand": "WEAPONMAINHAND", "Off Hand": "WEAPONOFFHAND", "Held In Off-hand": "HOLDABLE",
  Ranged: "RANGED", Thrown: "THROWN", Relic: "RELIC",
};
const rows = [];
for (const id of missing) {
  try {
    const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { headers: { "user-agent": UA } });
    const j = res.ok ? await res.json() : {};
    const name = j.name || wanted.get(id).name;
    const quality = QUALITIES[j.quality] ?? null;
    const tip = String(j.tooltip ?? "");
    const slotText = (tip.match(/<td>([A-Za-z -]+)<\/td><th>/) ?? [])[1];
    let inv = SLOT_TYPES[slotText] ?? null;
    if (inv === "WEAPONOFFHAND" && /Shield/.test(tip)) inv = "SHIELD";
    if (inv === "RANGED" && />Wand</.test(tip)) inv = "RANGEDRIGHT";
    const req = Number((tip.match(/Requires Level (?:<!--rlvl-->)?(\d+)/) ?? [])[1]) || null;
    const ilvl = Number((tip.match(/Item Level (?:<!--ilvl-->)?(\d+)/) ?? [])[1]) || null;
    rows.push({
      id, name, quality, quality_color: quality ? COLORS[quality] : null, inventory_type: inv,
      level: ilvl, required_level: req, required_level_scanned: false,
      icon_name: (j.icon || wanted.get(id).icon || null)?.toLowerCase() ?? null,
      source: "auto_new", verified: false, hidden: false,
    });
  } catch (e) {
    console.warn(`item ${id}: ${e.message}`);
  }
  await sleep(150);
}
if (rows.length) {
  // ignoreDuplicates: never overwrite a row that appeared meanwhile
  const { error } = await db.from("items").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}
console.log(`Added ${rows.length} items`);
