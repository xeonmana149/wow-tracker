// Pulls the level-60 pre-BiS list for every spec from classicwowforever.com
// (2026-12-08, "hook this list up as a base for pre bis too") into
// lib/bisLists.json, which the profile's Pre-BiS card shows for the
// character's class and main spec. Run it again whenever the site's lists
// change:
//
//   node scripts/import-bis-lists.mjs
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

const index = await get(`${BASE}/bis-list/`);
const links = [...new Set([...index.matchAll(/href="(?:https:\/\/classicwowforever\.com)?(\/bis-list\/([a-z-]+)\/)"/g)].map((m) => m[1]))];
const specs = {};
for (const link of links) {
  const key = link.split("/")[2];
  const html = await get(BASE + link);
  const title = clean((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) ?? [])[1] ?? key);
  const slots = parseSpec(html);
  console.log(`${key}: ${slots.length} slots`);
  if (slots.length) specs[key] = { title, url: BASE + link, slots };
  await sleep(400);
}

const out = { source: `${BASE}/bis-list/`, fetched: new Date().toISOString().slice(0, 10), specs };
fs.writeFileSync(path.join(ROOT, "lib", "bisLists.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`Wrote ${Object.keys(specs).length} specs to lib/bisLists.json`);
