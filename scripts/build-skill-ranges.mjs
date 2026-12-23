// Builds lib/data/skill-ranges.json from the encyclopedia: the skill each
// recipe needs and where it turns yellow, green and grey in Forever.
// from: 1 = a trainer (rw in the encyclopedia, with no recipe item), 2 = a
// recipe item, 0 = a quest, a specialisation or not known.
// Run: node scripts/build-skill-ranges.mjs
import { readFileSync, writeFileSync } from "node:fs";

const byProf = JSON.parse(readFileSync("data/encyclopedia/IndependentReference.json", "utf8")).PROFESSION_RECIPES;
// Goblin or gnomish engineers only, and two cooks learn from quests
const SPECIAL = /goblin|gnomish|^The Big One$|^Dimensional Ripper|^Ultrasafe|^Smoked Desert Dumplings$|^Spinefin Halibut$/i;
const out = {};
for (const [prof, l] of Object.entries(byProf)) {
  for (const r of Object.values(l)) {
    if (!r?.n || !(r.gr > 0) || /^(Plans|Recipe|Schematic|Pattern|Formula|Manual): /.test(r.n)) continue;
    // [needs, yellow, green, grey, from, recipe item]
    out[`${prof}|${r.n}`.toLowerCase()] = [r.req ?? 0, r.y, r.g, r.gr, r.ri ? 2 : (r.rw || r.start) && !SPECIAL.test(r.n) ? 1 : 0, r.ri ?? 0];
  }
}
writeFileSync("lib/data/skill-ranges.json", JSON.stringify(out));
console.log(Object.keys(out).length, "recipes");
