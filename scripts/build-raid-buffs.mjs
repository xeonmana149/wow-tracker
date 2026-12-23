// Builds lib/data/raid-buffs.json: what top raiders have on when the boss is
// pulled, by role, and the stones and oils on their weapons, from
// scripts/data/wcl-buffs.json and lib/data/wcl-enchants.json
// (import-wcl-enchants.mts --buffs). Items are worded by Wowhead's Forever
// pages; an item whose page doesn't match its buff stops the build.
// Run: node scripts/build-raid-buffs.mjs
import { readFileSync, writeFileSync } from "node:fs";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const ROLE = {};
for (const [role, l] of Object.entries({
  tank: ["Druid/Guardian", "Paladin/Protection", "Warrior/Protection"],
  healer: ["Druid/Restoration", "Paladin/Holy", "Priest/Discipline", "Priest/Holy", "Shaman/Restoration"],
  ranged: ["Hunter/BeastMastery", "Hunter/Marksmanship", "Hunter/Survival"],
  caster: ["Druid/Balance", "Mage/Arcane", "Mage/Fire", "Mage/Frost", "Priest/Shadow", "Shaman/Elemental", "Warlock/Affliction", "Warlock/Demonology", "Warlock/Destruction"],
  melee: ["Druid/Feral", "Paladin/Retribution", "Rogue/Assassination", "Rogue/Combat", "Rogue/Subtlety", "Shaman/Enhancement", "Warrior/Arms", "Warrior/Fury"],
})) for (const s of l) ROLE[s] = role;

// buff spell -> the item that gives it, a word its page must have, its kind
const FROM = {
  17538: [13452, /Mongoose/, "Elixir"], 17539: [13454, /Greater Arcane Elixir/, "Elixir"], 11405: [9206, /Greater Strength/, "Elixir"], 7844: [6373, /Fire/, "Elixir"], 11474: [9264, /Shadow Power/, "Elixir"],
  1250920: [250329, /Phalanx/, "Elixir"], 1250931: [250335, /Greater Fortitude/, "Elixir"], 1250972: [250343, /Nature Power/, "Elixir"], 11348: [13445, /Greater Defense/, "Elixir"], 11371: [9088, /Gift of Arthas/, "Elixir"],
  17628: [13512, /Supreme Power/, "Flask"], 17627: [13511, /Distilled Wisdom/, "Flask"], 17626: [13510, /Titans/, "Flask"], 1293741: [274274, /Aggression/, "Flask"],
  17038: [12820, /Firewater/, "Other"], 16323: [12451, /Juju Power/, "Other"], 16329: [12460, /Juju Might/, "Other"], 25804: [21151, /Rumsey/, "Drink"], 22790: [18284, /Kreeg/, "Drink"], 22789: [18269, /Gordok/, "Drink"],
  10667: [8410, /R\.O\.I\.D/, "Other"], 10669: [8412, /Scorpok/, "Other"], 10692: [8423, /Cerebral/, "Other"],
};
const STONES = { 25: [3824, /Shadow Oil/], 26: [3829, /Frost Oil/], 1643: [12404, /Dense Sharpening/], 1703: [12643, /Dense Weightstone/], 2506: [18262, /Elemental Sharpening/], 2625: [20747, /Lesser Mana Oil/], 2626: [20746, /Lesser Wizard Oil/], 2627: [20750, /^Wizard Oil/] };
const WORLD = /Rallying Cry|Songflower|Warchief|Spirit of Zandalar|Fengus|Mol'dar|Slip'kik|Sayge|Dark Fortune|Traces of Silithyst/i;

const text = (h) => h.replace(/<!--.*?-->/gs, "").replace(/<br\s*\/?>|<\/(div|td|tr|table)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").split("\n").map((x) => x.trim()).filter(Boolean);
async function tip(kind, id) {
  const r = await fetch(`https://nether.wowhead.com/forever/tooltip/${kind}/${id}`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`${kind} ${id}: ${r.status}`);
  const j = await r.json();
  return { name: j.name, icon: j.icon ?? null, lines: text(j.tooltip ?? "") };
}
async function item([id, re]) {
  const t = await tip("item", id);
  if (!re.test(t.name)) throw new Error(`item ${id} is ${t.name}, not ${re}`);
  const use = (t.lines.find((l) => /^Use:/.test(l)) ?? "").replace(/^Use:\s*/, "").replace(/\s*\([\d.]+ (Sec|Mins?|Hours?|Hrs?) Cooldown\)/gi, "");
  return { id, name: t.name, icon: t.icon, use, bop: t.lines.some((l) => /^Binds when picked up/i.test(l)) };
}

const { specs, fetched, boss } = read("scripts/data/wcl-buffs.json");
const roles = {};
const world = new Set(), other = {}, food = new Set();
for (const [spec, s] of Object.entries(specs)) {
  const r = (roles[ROLE[spec]] ??= { players: 0, buffs: {}, food: {} });
  r.players += s.players;
  for (const [k, n] of s.buffs) {
    const [id, name] = k.split("|");
    if (WORLD.test(name)) world.add(name);
    if (name === "Well Fed") { food.add(id); r.food[id] = (r.food[id] ?? 0) + n; }
    else if (FROM[id]) r.buffs[id] = (r.buffs[id] ?? 0) + n;
    else other[k] = (other[k] ?? 0) + n;
  }
}
const [items, stones, foods] = await Promise.all([
  Promise.all(Object.entries(FROM).map(async ([b, f]) => [b, { ...(await item(f)), kind: f[2] }])),
  Promise.all(Object.entries(STONES).map(async ([b, f]) => [b, await item(f)])),
  Promise.all([...food].map(async (id) => [id, (await tip("spell", id)).lines.slice(-1)[0]])),
]);
const byBuff = Object.fromEntries(items), byStone = Object.fromEntries(stones), byFood = Object.fromEntries(foods);
const list = (o, f) => Object.entries(o).map(([id, n]) => ({ ...f(id), n })).sort((a, b) => b.n - a.n);
const temp = Object.fromEntries(Object.entries(read("lib/data/wcl-enchants.json").specs).map(([k, s]) => [k, Object.fromEntries(Object.entries(s.temporary).map(([slot, l]) => [slot, l.filter(([e]) => byStone[e]).map(([e, n]) => ({ ...byStone[e], n }))]))]));
writeFileSync("lib/data/raid-buffs.json", JSON.stringify({
  fetched, boss, pulls: Object.values(specs).reduce((n, s) => n + s.players, 0), worldBuffs: [...world],
  roles: Object.fromEntries(Object.entries(roles).map(([k, r]) => [k, { players: r.players, buffs: list(r.buffs, (id) => byBuff[id]), food: list(r.food, (id) => ({ text: byFood[id] })) }])),
  stones: temp,
}) + "\n");
for (const [k, r] of Object.entries(roles)) console.log(k, r.players, list(r.buffs, (id) => ({ x: byBuff[id].name })).map((x) => `${x.x}=${x.n}`).join(", "), "| food", list(r.food, (id) => ({ x: byFood[id] })).map((x) => `${x.x}=${x.n}`).join(" / "));
console.log("world buffs seen:", [...world].join(", ") || "none"); for (const x of [...items, ...stones]) console.log(x[1].name, "|", x[1].use, x[1].bop ? "| BoP" : "");
