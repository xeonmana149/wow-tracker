// Builds lib/data/enchants.json: every enchant, armor kit, scope, spike and
// arcanum the encyclopedia knows for Forever, with its effect worded as
// Wowhead's Forever pages word it now (2026-12-24).
// Run: node scripts/build-enchants.mjs
import { readFileSync, writeFileSync } from "node:fs";

const I = JSON.parse(readFileSync("data/encyclopedia/IndependentReference.json", "utf8"));
const clean = (h) => h.replace(/<!--.*?-->/gs, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(div|td|tr|table)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function wording(o) {
  const url = `https://nether.wowhead.com/forever/tooltip/${o.i ? `item/${o.i}` : `spell/${o.s}`}`;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (r.status === 404) return null;
      if (r.ok) {
        const j = await r.json();
        const l = clean(j.tooltip ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
        return { name: j.name, icon: j.icon ?? null, text: (l.find((x) => /^Use:/.test(x)) ?? l.filter((x) => /enchant|increase|chance|attach|weapon/i.test(x)).sort((a, b) => b.length - a.length)[0] ?? "").replace(/^Use:\s*/, "") };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 800));
  }
  return undefined;
}

const all = I.ENCHANT_OPTIONS;
const out = [];
const gone = [], failed = [];
let at = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (at < all.length) {
    const n = at++, o = all[n];
    const w = await wording(o);
    if (w === undefined) failed.push(o.n);
    if (w === null) gone.push(o.n);
    if (!w) continue;
    let [label, stats] = I.ENCHANTS[o.e];
    // The encyclopedia names some resistances after the wrong school, and
    // Constitution's health is Classic's: Wowhead's words win
    const school = /\b(\d+) (?:to )?(fire|frost|arcane|nature|shadow) resistance/i.exec(w.text.replace(/\+/g, ""));
    if (school && !/all/i.test(label)) { label = `+${school[1]} ${school[2][0].toUpperCase()}${school[2].slice(1).toLowerCase()} Resistance`; stats = { [`${school[2].toUpperCase()}_RES`]: Number(school[1]) }; }
    const only = Object.entries(stats), said = [...w.text.matchAll(/\b\d+\b/g)].map((m) => Number(m[0]));
    const named = /Cloak - (?:Lesser |Greater )?(Fire|Frost|Nature|Shadow|Arcane) Resistance$/.exec(o.n);
    if (named) { const n = only[0]?.[1] ?? said[0]; label = `+${n} ${named[1]} Resistance`; stats = { [`${named[1].toUpperCase()}_RES`]: n }; }
    // One stat, one number in the words, and they differ
    else if (only.length === 1 && said.length === 1 && said[0] !== only[0][1] && !/hit points/.test(w.text)) { label = label.replace(String(only[0][1]), String(said[0])); stats = { [only[0][0]]: said[0] }; }
    const hp = /adds (\d+) hit points/i.exec(w.text);
    if (hp) { label = `+${hp[1]} Health`; stats = { ITEM_MOD_HEALTH_SHORT: Number(hp[1]) }; }
    out[n] = { id: o.e, name: w.name ?? o.n, label, text: w.text, icon: w.icon, weapon: o.c === 2, inv: o.t, sub: o.m, spell: o.s ?? null, item: o.i ?? null, prof: o.p ?? null, skill: o.req ?? null, from: o.src ?? null, off: o.st === 0, stats };
  }
}));
writeFileSync("lib/data/enchants.json", JSON.stringify({ source: "Wowhead (WoW Forever)", fetched: new Date().toISOString().slice(0, 10), enchants: out.filter(Boolean) }) + "\n");
console.log(out.filter(Boolean).length, "enchants; not on Wowhead:", gone.join(", ") || "none", "; failed:", failed.join(", ") || "none");
