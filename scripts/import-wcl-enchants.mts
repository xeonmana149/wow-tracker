// Which enchants, stones and oils the top raiders of each spec use
// (2026-12-24, "Warcraft Logs enchant popularity among top-performing
// players") -> lib/data/wcl-enchants.json, read by lib/enchants.ts.
//
//   npx tsx scripts/import-wcl-enchants.mts [--fresh] [--only=Paladin/Retribution]
//
// Same as import-wcl-bis.mts: gear costs ~18 of the hour's 1000 API points
// per spec, and the site shares them, so it stops at 70% and the next run
// carries on with the specs still missing.

import fs from "node:fs";

for (const l of fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const FRESH = process.argv.includes("--fresh");
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const BOSS = 3337; // Hyjal Summit, the most ranked kills
const BUDGET = 0.7;
const PER_SPEC = 25;

const SPECS: Record<string, string[]> = {
  Druid: ["Balance", "Feral", "Guardian", "Restoration"], Hunter: ["BeastMastery", "Marksmanship", "Survival"], Mage: ["Arcane", "Fire", "Frost"],
  Paladin: ["Holy", "Protection", "Retribution"], Priest: ["Discipline", "Holy", "Shadow"], Rogue: ["Assassination", "Combat", "Subtlety"],
  Shaman: ["Elemental", "Enhancement", "Restoration"], Warlock: ["Affliction", "Demonology", "Destruction"], Warrior: ["Arms", "Fury", "Protection"],
};
const HEALERS = new Set(["Druid/Restoration", "Priest/Holy", "Priest/Discipline", "Paladin/Holy", "Shaman/Restoration"]);
const SLOT: Record<number, string> = { 0: "Head", 1: "Neck", 2: "Shoulders", 4: "Chest", 6: "Legs", 7: "Feet", 8: "Wrists", 9: "Hands", 14: "Back", 15: "Main Hand", 16: "Off Hand", 17: "Ranged / Relic" };

const tr = (await fetch("https://www.warcraftlogs.com/oauth/token", {
  method: "POST",
  headers: { Authorization: "Basic " + Buffer.from(`${process.env.WCL_CLIENT_ID}:${process.env.WCL_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
  body: "grant_type=client_credentials",
}).then((r) => r.json())) as { access_token?: string };
if (!tr.access_token) throw new Error("No Warcraft Logs token (WCL_CLIENT_ID / WCL_CLIENT_SECRET)");
async function gql(query: string) {
  const r = await fetch("https://www.warcraftlogs.com/api/v2/client", { method: "POST", headers: { Authorization: `Bearer ${tr.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query }) });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}
const points = async () => (await gql(`{ rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }`)).rateLimitData as { limitPerHour: number; pointsSpentThisHour: number; pointsResetIn: number };

type Gear = { id: number; permanentEnchant?: number | string; temporaryEnchant?: number | string };
type Count = [number, number][]; // [enchant id, players], most used first
type Spec = { players: number; slots: Record<string, { worn: number; enchants: Count }>; temporary: Record<string, Count> };

const OUT = new URL("../lib/data/wcl-enchants.json", import.meta.url);
const specs: Record<string, Spec> = !FRESH && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")).specs : {};
const save = () => fs.writeFileSync(OUT, JSON.stringify({ source: "https://forever.warcraftlogs.com", fetched: new Date().toISOString().slice(0, 10), boss: BOSS, specs }) + "\n");
const sorted = (m: Map<number, number>): Count => [...m].sort((a, b) => b[1] - a[1]).slice(0, 8);

for (const [cls, list] of Object.entries(SPECS)) for (const spec of list) {
  const key = `${cls}/${spec}`;
  if (specs[key] || (ONLY && ONLY !== key)) continue;
  const p = await points();
  if (p.limitPerHour * BUDGET - p.pointsSpentThisHour < PER_SPEC) {
    console.log(`Stopping at ${Math.round(p.pointsSpentThisHour)} of ${p.limitPerHour} points; run again in ${Math.ceil(p.pointsResetIn / 60)} min`);
    process.exit(0);
  }
  const data = await gql(`{ worldData { encounter(id: ${BOSS}) { characterRankings(metric: ${HEALERS.has(key) ? "hps" : "dps"}, className: "${cls}", specName: "${spec}", includeCombatantInfo: true) } } }`);
  const ranks = ((data.worldData.encounter?.characterRankings?.rankings ?? []) as { gear?: Gear[] }[]).filter((r) => r.gear?.length);
  const slots = new Map<string, { worn: number; m: Map<number, number> }>();
  const temp = new Map<string, Map<number, number>>();
  for (const r of ranks) {
    const offhand = !!r.gear![16]?.id;
    r.gear!.forEach((g, i) => {
      if (!SLOT[i] || !g?.id) return;
      // Two-handers have their own enchants
      const slot = i === 15 && !offhand ? "Main Hand alone" : SLOT[i];
      const s = slots.get(slot) ?? { worn: 0, m: new Map() };
      s.worn++;
      const e = Number(g.permanentEnchant);
      if (e) s.m.set(e, (s.m.get(e) ?? 0) + 1);
      slots.set(slot, s);
      const t = Number(g.temporaryEnchant);
      if (t) { const m = temp.get(slot) ?? new Map<number, number>(); m.set(t, (m.get(t) ?? 0) + 1); temp.set(slot, m); }
    });
  }
  specs[key] = { players: ranks.length, slots: Object.fromEntries([...slots].map(([k, v]) => [k, { worn: v.worn, enchants: sorted(v.m) }])), temporary: Object.fromEntries([...temp].map(([k, v]) => [k, sorted(v)])) };
  save();
  console.log(key, ranks.length, ONLY ? JSON.stringify({ sample: ranks[0], ...specs[key] }).slice(0, 5000) : "");
}
// What they had on when the boss was pulled: every fight's CombatantInfo has
// each player's buffs. The fights with the most ranked players come first.
const FIGHTS = 60;
if (!ONLY && process.argv.includes("--buffs")) {
  type Ranked = { name: string; report?: { code: string; fightID: number } };
  const fights = new Map<string, Map<string, string>>(); // "code|fight" -> player -> spec
  const all = Object.entries(SPECS).flatMap(([cls, l]) => l.map((s) => [cls, s]));
  for (let i = 0; i < all.length; i += 7) {
    const part = all.slice(i, i + 7);
    const data = await gql(`{ worldData { encounter(id: ${BOSS}) { ${part.map(([c, s], n) => `r${n}: characterRankings(metric: ${HEALERS.has(`${c}/${s}`) ? "hps" : "dps"}, className: "${c}", specName: "${s}")`).join(" ")} } } }`);
    part.forEach(([c, s], n) => {
      for (const r of (data.worldData.encounter[`r${n}`]?.rankings ?? []) as Ranked[]) {
        if (!r.report) continue;
        const k = `${r.report.code}|${r.report.fightID}`;
        fights.set(k, (fights.get(k) ?? new Map()).set(r.name, `${c}/${s}`));
      }
    });
  }
  const left = new Map(fights);
  const seen: Record<string, number> = {};
  const buffs: Record<string, { players: number; m: Map<string, number> }> = {};
  for (let n = 0; n < FIGHTS && left.size; n++) {
    // The fight that adds most to the specs with the fewest players so far
    const [k, who] = [...left].map((x) => [x, [...x[1].values()].reduce((t, s) => t + 1 / (1 + (seen[s] ?? 0)), 0)] as const).sort((x, y) => y[1] - x[1])[0][0];
    left.delete(k);
    if (n % 10 === 0) { const p = await points(); if (p.limitPerHour * BUDGET - p.pointsSpentThisHour < 35) { console.log("buffs: stopped at", n, "fights"); break; } }
    const [code, fight] = k.split("|");
    const d = await gql(`{ reportData { report(code: "${code}") { masterData { actors(type: "Player") { id name } } events(dataType: CombatantInfo, fightIDs: [${fight}], limit: 100) { data } } } }`).catch(() => null);
    const rep = d?.reportData?.report;
    const names = new Map<number, string>((rep?.masterData?.actors ?? []).map((a: { id: number; name: string }) => [a.id, a.name]));
    for (const e of (rep?.events?.data ?? []) as { sourceID: number; auras?: { name: string; ability: number }[] }[]) {
      const spec = who.get(names.get(e.sourceID) ?? "");
      if (!spec || !e.auras?.length) continue;
      seen[spec] = (seen[spec] ?? 0) + 1;
      const b = (buffs[spec] ??= { players: 0, m: new Map() });
      b.players++;
      for (const a of new Set(e.auras.map((x) => `${x.ability}|${x.name}`))) b.m.set(a, (b.m.get(a) ?? 0) + 1);
    }
  }
  fs.writeFileSync(new URL("./data/wcl-buffs.json", import.meta.url), JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), boss: BOSS, specs: Object.fromEntries(Object.entries(buffs).map(([k, v]) => [k, { players: v.players, buffs: [...v.m].sort((x, y) => y[1] - x[1]) }])) }) + "\n");
}
const p = await points();
console.log(`${Object.keys(specs).length} specs; ${Math.round(p.pointsSpentThisHour)} of ${p.limitPerHour} points used this hour`);
