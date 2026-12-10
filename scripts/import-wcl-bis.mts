// Pre-built sets from what the top raiders wear (2026-12-10, "a way we can
// steal their list and create our own bis/pre-bis from the list on the
// website") -> lib/data/wcl-bis.json, a source in lib/bis.ts.
//
// For every spec, asks Warcraft Logs Forever for the top 100 of that spec
// on a few raid bosses (with each player's gear), takes each player once
// (their best-ranked kill), and counts what they wear in every slot. The
// set's pick is the most worn item, the alternatives the next most worn,
// each noted with how many of the top players wear it.
//
//   npx tsx scripts/import-wcl-bis.mts [--fresh] [encounterId ...]
//
// Gear is dear: ~18 of Warcraft Logs' 1000 API points an hour per boss per
// spec, and the site shares those points. So it stops at 70% of the hour's
// points, keeps what it has, and the next run (an hour later) carries on
// with the specs still missing. --fresh starts over. Run it again as gear
// moves on.

import fs from "node:fs";

for (const l of fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^"|"$/g, "");
}

// Onyxia, and Hyjal Summit's first three (the most kills, 2026-12-10)
const FRESH = process.argv.includes("--fresh");
const BOSSES = process.argv.slice(2).map(Number).filter(Boolean);
if (!BOSSES.length) BOSSES.push(251084, 3337);
const BUDGET = 0.7; // share of the hour's points this may spend
const PER_SPEC = 20 * BOSSES.length; // points, roughly
const MIN_PLAYERS = 10;
const ALTS = 5;

const SPECS: Record<string, string[]> = {
  Druid: ["Balance", "Feral", "Guardian", "Restoration"],
  Hunter: ["BeastMastery", "Marksmanship", "Survival"],
  Mage: ["Arcane", "Fire", "Frost"],
  Paladin: ["Holy", "Protection", "Retribution"],
  Priest: ["Discipline", "Holy", "Shadow"],
  Rogue: ["Assassination", "Combat", "Subtlety"],
  Shaman: ["Elemental", "Enhancement", "Restoration"],
  Warlock: ["Affliction", "Demonology", "Destruction"],
  Warrior: ["Arms", "Fury", "Protection"],
};
const HEALERS = new Set(["Druid/Restoration", "Priest/Holy", "Priest/Discipline", "Paladin/Holy", "Shaman/Restoration"]);
// Warcraft Logs' gear index -> the gear card's slot (lib/bisSlots.ts GEAR_SLOTS)
const SLOT: Record<number, string> = {
  0: "Head", 1: "Neck", 2: "Shoulders", 4: "Chest", 5: "Waist", 6: "Legs", 7: "Feet", 8: "Wrists", 9: "Hands",
  10: "Ring", 11: "Ring", 12: "Trinket", 13: "Trinket", 14: "Back", 15: "Main Hand", 16: "Off Hand", 17: "Ranged / Relic",
};
const ORDER = ["Head", "Neck", "Shoulders", "Back", "Chest", "Wrists", "Hands", "Waist", "Legs", "Feet", "Ring", "Trinket", "Main Hand", "Off Hand", "Ranged / Relic"];
const QUALITY: Record<string, string> = { uncommon: "#1eff00", rare: "#0070dd", epic: "#a335ee", legendary: "#ff8000" };

const tr = (await fetch("https://www.warcraftlogs.com/oauth/token", {
  method: "POST",
  headers: {
    Authorization: "Basic " + Buffer.from(`${process.env.WCL_CLIENT_ID}:${process.env.WCL_CLIENT_SECRET}`).toString("base64"),
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body: "grant_type=client_credentials",
}).then((r) => r.json())) as { access_token?: string };
if (!tr.access_token) throw new Error("No Warcraft Logs token (WCL_CLIENT_ID / WCL_CLIENT_SECRET)");
async function gql(query: string) {
  const r = await fetch("https://www.warcraftlogs.com/api/v2/client", {
    method: "POST",
    headers: { Authorization: `Bearer ${tr.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}

type Gear = { id: number; name: string; quality?: string; icon?: string };
type Rank = { name: string; amount: number; server?: { name: string; region: string }; gear?: Gear[] };
type Item = { id: number; name: string; icon: string | null; color?: string; note?: string };

const OUT = new URL("../lib/data/wcl-bis.json", import.meta.url);
const old = !FRESH && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;
const sets: Record<string, unknown> = old?.sets ?? {};
const done = new Set<string>(old?.tried ?? []);
const save = () =>
  fs.writeFileSync(
    OUT,
    JSON.stringify({ source: "https://forever.warcraftlogs.com", fetched: new Date().toISOString().slice(0, 10), bosses: BOSSES, tried: [...done], sets }) + "\n"
  );
async function pointsLeft() {
  const r = (await gql(`{ rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }`)).rateLimitData;
  return { left: r.limitPerHour * BUDGET - r.pointsSpentThisHour, resetIn: r.pointsResetIn as number };
}
let stopped = false;
outer: for (const [cls, specs] of Object.entries(SPECS)) {
  for (const spec of specs) {
    if (done.has(`${cls}/${spec}`)) continue;
    const { left, resetIn } = await pointsLeft();
    if (left < PER_SPEC) {
      console.log(`Stopping to leave Warcraft Logs points for the site; run again in ${Math.ceil(resetIn / 60)} min for the rest.`);
      stopped = true;
      break outer;
    }
    const metric = HEALERS.has(`${cls}/${spec}`) ? "hps" : "dps";
    const fields = BOSSES.map(
      (id) => `e${id}: encounter(id: ${id}) { characterRankings(metric: ${metric}, className: "${cls}", specName: "${spec}", includeCombatantInfo: true) }`
    ).join(" ");
    const data = await gql(`{ worldData { ${fields} } }`);
    // Each player once, from their best-ranked kill across the bosses
    const players = new Map<string, Rank>();
    for (const id of BOSSES) {
      for (const r of (data.worldData[`e${id}`]?.characterRankings?.rankings ?? []) as Rank[]) {
        const key = `${r.name}|${r.server?.name}|${r.server?.region}`;
        if (!players.has(key) && r.gear?.length) players.set(key, r);
      }
    }
    const n = players.size;
    done.add(`${cls}/${spec}`);
    if (n < MIN_PLAYERS) {
      console.log(`${spec} ${cls}: ${n} players, skipped`);
      save();
      continue;
    }
    // slot -> item id -> [players wearing it, item]
    const counts = new Map<string, Map<number, [number, Gear]>>();
    for (const p of players.values()) {
      const seen = new Set<string>();
      p.gear!.forEach((g, i) => {
        const slot = SLOT[i];
        if (!slot || !g.id || seen.has(`${slot}:${g.id}`)) return;
        seen.add(`${slot}:${g.id}`);
        const m = counts.get(slot) ?? new Map();
        const c = m.get(g.id) ?? [0, g];
        c[0] += 1;
        m.set(g.id, c);
        counts.set(slot, m);
      });
    }
    const item = ([count, g]: [number, Gear]): Item => ({
      id: g.id,
      name: g.name,
      icon: g.icon ? g.icon.replace(/\.jpg$/, "") : null,
      ...(g.quality && QUALITY[g.quality] ? { color: QUALITY[g.quality] } : {}),
      note: `Worn by ${count} of ${n} (${Math.round((100 * count) / n)}%)`,
    });
    const slots: { slot: string; pick: Item; alts: Item[] }[] = [];
    for (const slot of ORDER) {
      const ranked = [...(counts.get(slot)?.values() ?? [])].sort((a, b) => b[0] - a[0]);
      if (!ranked.length) continue;
      if (slot === "Ring" || slot === "Trinket") {
        // the two most worn, each with the rest as alternatives
        const rest = ranked.slice(2, 2 + ALTS).map(item);
        ranked.slice(0, 2).forEach((r, i) => slots.push({ slot: `${slot} ${i + 1}`, pick: item(r), alts: rest }));
      } else {
        slots.push({ slot, pick: item(ranked[0]), alts: ranked.slice(1, 1 + ALTS).map(item) });
      }
    }
    const name = spec === "BeastMastery" ? "Beast Mastery" : spec;
    const key = `${name}-${cls}`.toLowerCase().replace(/\s+/g, "-");
    sets[key] = { cls, spec: name, players: n, slots };
    save();
    console.log(`${name} ${cls}: ${n} players`);
  }
}
save();
console.log(`${Object.keys(sets).length} sets in lib/data/wcl-bis.json${stopped ? " (not finished)" : ""}`);
