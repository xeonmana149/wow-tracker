import "server-only";
import { readFileSync } from "fs";
import path from "path";

// The Forever Encyclopedia on the website (2026-12-09, "can we remove the
// forever encylopedia from the game and put it all onto the website" /
// "Move everything"). Forever UI used to build this in game from ~20 MB of
// data on every login; the same data now lives in data/encyclopedia/*.json
// (scripts/export-encyclopedia-web.py) and this builds the same links the
// addon's Encyclopedia:RefreshData did: which NPCs drop or sell an item,
// which quests reward it, what a recipe needs, who teaches a pet ability...
//
// Built once per server instance, on first use.

const DIR = path.join(process.cwd(), "data", "encyclopedia");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const load = (name: string): Any => JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const arr = <T = Any>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v && typeof v === "object" ? (Object.values(v) as T[]) : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export type Kind = "item" | "npc" | "quest" | "object" | "set" | "faction" | "book" | "family" | "ability" | "dungeon" | "recipe";
export type Ref = { kind: Kind; id: string; name: string; sub?: string | null };

export type Location = { mapID: number; x: number; y: number; zone?: string | null; provider?: string };

export type Source = {
  type: string; // "Drop", "Vendor", "Quest", "Object", "Container", "Crafted", "Teaches", "Reputation", "Boss", "Merchant's Favor", "Set"
  ref: Ref | null;
  chance?: number | null;
  note?: string | null;
  classic?: boolean; // a Classic reference, not seen in Forever
  standing?: string | null;
  cost?: string | null;
};

export type Item = {
  id: number;
  name: string;
  quality: number | null;
  slot: string | null;
  itemClass: string | null;
  subclass: string | null;
  itemLevel: number | null;
  requiredLevel: number | null;
  binding: string | null;
  stats: string[];
  icon: string | null;
  summary: string | null;
  provider: string | null;
  verifiedAt: string | null;
  unavailable: string | null; // why the item can't be had in Forever, if known
  url: string | null;
  sources: Source[];
  contains: Ref[]; // a container's contents
  reagentFor: Ref[]; // recipes that use it
  rewardFrom: Ref[]; // same as quest sources, kept for convenience
  sets: Ref[];
};

export type Npc = {
  id: number;
  name: string;
  title: string | null;
  level: number | null;
  maxLevel: number | null;
  type: string | null;
  family: string | null;
  classification: string | null;
  side: string | null;
  zone: string | null;
  location: Location | null;
  vendor: boolean;
  trainer: boolean;
  questGiver: boolean;
  provider: string | null;
  url: string | null;
  drops: { item: Ref; chance: number | null; classic: boolean }[];
  sells: { item: Ref; note: string | null }[];
  starts: Ref[];
  ends: Ref[];
  tame: { family: string; level: string | null; rare: boolean; note: string | null; teaches: string[] } | null;
  boss: { dungeon: Ref } | null;
};

export type QuestReward = { item: Ref; choice: boolean; count: number };

export type Quest = {
  id: number;
  name: string;
  level: number | null;
  required: number | null;
  side: string | null;
  zone: string | null;
  starts: string | null;
  turnin: string | null;
  starters: Ref[];
  finishers: Ref[];
  classes: string[];
  repeatable: boolean;
  objective: string | null;
  objectives: { name: string; count: number; type: string }[];
  rewards: QuestReward[];
  xp: number | null;
  reputation: { name: string; amount: number }[];
  previous: Ref[];
  next: Ref[];
  location: Location | null;
  dungeon: Ref | null;
  provider: string | null;
  url: string | null;
};

export type GearSet = { id: string; name: string; group: string | null; section: string | null; armor: string | null; pieces: { item: Ref; slot: string | null; icon: string | null }[]; bonuses: { pieces: number; text: string }[] };
export type Faction = { id: string; name: string; status: number | null; vendors: { npc: Ref; zone: string | null; location: Location | null }[]; rewards: { item: Ref; standing: string | null; type: string | null; icon: string | null }[] };
export type Book = { id: string; name: string; itemId: number | null; questId: number | null; zone: string | null; subzone: string | null; note: string | null; set: string | null; location: Location | null; container: string | null };
export type PetFamily = { name: string; role: string | null; diet: string[]; note: string | null; modifiers: Record<string, string>; icon: string | null; abilities: string[]; trainerAbilities: string[]; tames: Ref[] };
export type PetAbility = { name: string; effect: string | null; source: string | null; icon: string | null; families: string[]; ranks: { rank: number; level: number | null; tp: number | null; desc: string | null; learnFrom: Ref[] }[] };
export type Dungeon = { key: string; name: string; short: string | null; level: string | null; side: string | null; zone: string | null; description: string | null; raid: boolean; bosses: { name: string; npc: Ref | null; loot: Ref[] }[]; quests: Ref[]; trash: Ref[] };
export type Recipe = { id: string; profession: string; name: string; skill: number | null; category: string | null; makes: Ref | null; plan: Ref | null; reagents: { item: Ref; count: number }[]; favorCost: number | null; trainerOnly: boolean };
export type TrainerSpell = { level: number; spellId: number; name: string; rank: number; talent: boolean; icon: number | null; quest: string | null; raceMask: number };

const SLOT_ORDER = ["Head", "Neck", "Shoulder", "Back", "Chest", "Shirt", "Tabard", "Wrist", "Hands", "Waist", "Legs", "Feet", "Finger", "Trinket"];

export const CLASS_NAMES: Record<string, string> = {
  "1": "Warrior", "2": "Paladin", "3": "Hunter", "4": "Rogue", "5": "Priest", "7": "Shaman", "8": "Mage", "9": "Warlock", "11": "Druid",
};

type Index = {
  items: Map<number, Item>;
  npcs: Map<number, Npc>;
  quests: Map<number, Quest>;
  objects: Map<number, { id: number; name: string; zone: string | null; items: { item: Ref; chance: number | null }[] }>;
  sets: Map<string, GearSet>;
  factions: Map<string, Faction>;
  books: Book[];
  bookTiers: { quest: string; questID: number | null; books: string; req: number | null; items: { item: Ref; quality: number | null; note: string | null }[] }[];
  families: Map<string, PetFamily>;
  abilities: Map<string, PetAbility>;
  dungeons: Map<string, Dungeon>;
  recipes: Map<string, Recipe>;
  recipesByProfession: Map<string, Recipe[]>;
  trainerSpells: Map<string, TrainerSpell[]>;
  petTrainers: Any[];
  weaponTrainers: Any[];
  weaponSkillNames: Record<string, string>;
  professionTrainers: Record<string, Any[]>;
  favorGuide: Any[];
  zoneByMap: Record<number, string>;
  generatedAt: string | null;
};

let INDEX: Index | null = null;

export const itemRef = (id: number, name: string): Ref => ({ kind: "item", id: String(id), name });
const npcRef = (n: { id: number; name: string }): Ref => ({ kind: "npc", id: String(n.id), name: n.name });
const questRef = (q: { id: number; name: string }): Ref => ({ kind: "quest", id: String(q.id), name: q.name });

function build(): Index {
  const R = load("ReferenceData");
  const IR = load("IndependentReference");
  const B = load("BulkReferenceData");
  const N = load("NpcReferenceData");
  const REL = load("NpcQuestRelations");
  const LOC = load("NpcLocationsData");
  const QD = load("QuestDiscoveryData");
  const favorVendors: Any = load("FavorVendors");
  const favorAudited: Any = load("FavorRecipeAudited");
  const favorReports: Any = load("FavorRecipeReports");
  const favorCautions: Any = load("FavorRecipeCautions");
  const favorEvidence: Any = load("FavorRecipeVendorEvidence");
  const vendorStock: Any = load("VendorStockEvidence");

  const items = new Map<number, Item>();
  const npcs = new Map<number, Npc>();
  const quests = new Map<number, Quest>();

  const item = (id: unknown, given?: unknown): Item | null => {
    // A few names were saved before the game had loaded the item
    const name = typeof given === "string" && /^retrieving item/i.test(given) ? undefined : given;
    const n = num(id);
    if (n == null || n <= 0) return null;
    let it = items.get(n);
    if (!it) {
      it = {
        id: n, name: typeof name === "string" && name ? name : `Item ${n}`, quality: null, slot: null, itemClass: null, subclass: null, itemLevel: null,
        requiredLevel: null, binding: null, stats: [], icon: null, summary: null, provider: null, verifiedAt: null, unavailable: null, url: null,
        sources: [], contains: [], reagentFor: [], rewardFrom: [], sets: [],
      };
      items.set(n, it);
    } else if (it.name.startsWith("Item ") && typeof name === "string" && name) it.name = name;
    return it;
  };
  const npc = (id: unknown, name?: unknown): Npc | null => {
    const n = num(id);
    if (n == null || n <= 0) return null;
    let x = npcs.get(n);
    if (!x) {
      x = {
        id: n, name: typeof name === "string" && name ? name : `NPC ${n}`, title: null, level: null, maxLevel: null, type: null, family: null, classification: null,
        side: null, zone: null, location: null, vendor: false, trainer: false, questGiver: false, provider: null, url: null,
        drops: [], sells: [], starts: [], ends: [], tame: null, boss: null,
      };
      npcs.set(n, x);
    }
    return x;
  };
  const fill = <T extends object>(target: T, from: Partial<T>) => {
    for (const [k, v] of Object.entries(from)) {
      const cur = (target as Any)[k];
      if ((cur == null || cur === "" || cur === 0) && v != null && v !== "") (target as Any)[k] = v;
    }
  };
  const sourceKeys = new Set<string>();
  const addSource = (it: Item | null, s: Source) => {
    if (!it) return;
    const key = `${it.id}|${s.type}|${s.ref?.kind}:${s.ref?.id}`;
    if (sourceKeys.has(key)) return;
    sourceKeys.add(key);
    it.sources.push(s);
  };
  const pushUnique = (list: Ref[], r: Ref | null) => {
    if (r && !list.some((x) => x.kind === r.kind && x.id === r.id)) list.push(r);
  };

  // ---- Items: Forever KB first, curated Wowhead records over the top
  for (const r of arr(B.items)) {
    const it = item(r.id, r.name);
    if (!it) continue;
    it.name = r.name ?? it.name;
    it.quality = num(r.quality);
    it.slot = r.slot && r.slot !== "Non-equippable" ? r.slot : null;
    it.itemClass = r.itemClass ?? null;
    it.subclass = r.subclass ?? null;
    it.itemLevel = num(r.itemLevel);
    it.requiredLevel = num(r.requiredLevel) || null;
    it.summary = r.sourceSummary ?? null;
    it.provider = r.provider ?? null;
    it.verifiedAt = r.verifiedAt ?? null;
    if (r.icon) it.icon = r.icon;
  }
  for (const [id, a] of Object.entries(B.availability ?? {})) {
    const it = item(id);
    const av = a as Any;
    if (it && av.status === "unavailable") it.unavailable = "Listed as unavailable in Forever on Wowhead";
  }
  for (const r of arr(R.items)) {
    const it = item(r.id, r.name);
    if (!it) continue;
    it.slot = it.slot ?? r.slot ?? null;
    it.icon = it.icon ?? r.icon ?? null;
    it.itemLevel = it.itemLevel ?? num(r.itemLevel);
    it.binding = r.binding ?? null;
    it.stats = arr<string>(r.stats);
    it.url = r.url ?? null;
  }

  // ---- NPCs: curated, then EverlookDB/Classic, then Forever KB, then locations
  for (const r of arr(R.npcs)) {
    const x = npc(r.id, r.name);
    if (!x) continue;
    fill(x, { title: r.title, level: num(r.level), side: r.side, type: r.type, zone: r.zone, url: r.url, provider: "Wowhead (WoW Forever)" });
  }
  for (const r of arr(N.npcs)) {
    const x = npc(r.id, r.name);
    if (!x || x.name.toLowerCase() !== String(r.name).toLowerCase()) continue;
    fill(x, {
      title: r.title, level: num(r.level), maxLevel: num(r.maxLevel), type: r.type, family: r.family, zone: r.zone, classification: r.classification, url: r.url,
      provider: r.classicOnly ? "WoW Forever Friends (Classic baseline)" : "EverlookDB (client and community references)",
    });
    x.vendor ||= !!r.vendor;
    x.trainer ||= !!r.trainer;
    x.questGiver ||= !!r.questGiver;
  }
  for (const r of arr(B.npcs)) {
    const x = npc(r.id, r.name);
    if (!x) continue;
    fill(x, { title: r.title, level: num(r.level), maxLevel: num(r.maxLevel), zone: r.zone, provider: "Forever KB (community source data)" });
    x.vendor ||= !!r.vendor;
    x.questGiver ||= !!r.questGiver;
  }
  for (const [id, r] of Object.entries(LOC.npcs ?? {})) {
    const l = r as Any;
    const x = npcs.get(Number(id));
    if (x && !x.location && num(l.mapID) && num(l.x) != null && num(l.y) != null) x.location = { mapID: l.mapID, x: l.x, y: l.y, provider: "Quest and map pin references" };
  }
  for (const [id, l] of Object.entries(REL.locations ?? {})) {
    const loc = l as Any;
    const x = npcs.get(Number(id));
    if (x && !x.location && num(loc.mapID)) x.location = { mapID: loc.mapID, x: loc.x, y: loc.y, provider: loc.provider ?? "Quest pin reference" };
  }

  // ---- Quests
  const quest = (id: unknown, name?: unknown): Quest | null => {
    const n = num(id);
    if (n == null || n <= 0) return null;
    let q = quests.get(n);
    if (!q) {
      q = {
        id: n, name: typeof name === "string" && name ? name : `Quest ${n}`, level: null, required: null, side: null, zone: null, starts: null, turnin: null,
        starters: [], finishers: [], classes: [], repeatable: false, objective: null, objectives: [], rewards: [], xp: null, reputation: [], previous: [], next: [],
        location: null, dungeon: null, provider: null, url: null,
      };
      quests.set(n, q);
    }
    return q;
  };
  const addReward = (q: Quest, it: Item | null, choice = false, count = 1) => {
    if (!it || q.rewards.some((r) => r.item.id === String(it.id))) return;
    q.rewards.push({ item: itemRef(it.id, it.name), choice, count });
    addSource(it, { type: "Quest", ref: questRef(q) });
    pushUnique(it.rewardFrom, questRef(q));
  };
  for (const r of arr(R.quests)) {
    const q = quest(r.id, r.name);
    if (!q) continue;
    fill(q, { level: num(r.level), required: num(r.required), side: r.side, starts: r.starts, turnin: r.turnin, url: r.url, provider: "Wowhead (WoW Forever)" });
    q.repeatable ||= !!r.repeatable;
    q.classes = arr<string>(r.classes);
    for (const id of arr(r.rewardIds)) addReward(q, item(id));
    for (const id of arr(r.npcIds)) {
      const x = npcs.get(Number(id));
      if (x) pushUnique(q.starters, npcRef(x));
    }
  }
  for (const r of arr(B.quests)) {
    const q = quest(r.id, r.name);
    if (!q) continue;
    fill(q, { level: num(r.level), required: num(r.required), side: r.side, zone: r.zone, starts: r.starts, turnin: r.turnin, provider: "Forever KB (community quest data)" });
    q.repeatable ||= !!r.repeatable;
    if (!q.classes.length) q.classes = arr<string>(r.classes);
    const c = r.classic;
    if (c) {
      for (const rw of arr(c.rewards)) addReward(q, item(rw.id, rw.name), !!rw.choice, num(rw.count) ?? 1);
      for (const o of arr(c.objectives)) if (o?.name) q.objectives.push({ name: o.name, count: num(o.count) ?? 1, type: o.type ?? "" });
      if (num(c.previous)) {
        const p = quests.get(Number(c.previous));
        q.previous.push(p ? questRef(p) : { kind: "quest", id: String(c.previous), name: `Quest ${c.previous}` });
      }
    }
  }
  const relQuest = (id: string, r: Any) => {
    const q = quest(id, r.name);
    if (!q) return;
    fill(q, { level: num(r.level), required: num(r.required), zone: r.zone, side: r.side ? r.side[0].toUpperCase() + r.side.slice(1) : null });
    for (const s of arr(r.starts)) {
      const x = npcs.get(Number(s));
      if (x) { pushUnique(q.starters, npcRef(x)); pushUnique(x.starts, questRef(q)); x.questGiver = true; }
    }
    for (const t of arr(r.turnins)) {
      const x = npcs.get(Number(t));
      if (x) { pushUnique(q.finishers, npcRef(x)); pushUnique(x.ends, questRef(q)); }
    }
  };
  for (const [id, r] of Object.entries(REL.quests ?? {})) relQuest(id, r);
  for (const [id, r] of Object.entries(LOC.quests ?? {})) relQuest(id, r);
  for (const [id, r] of Object.entries(QD.records ?? {})) {
    const d = r as Any;
    const q = quests.get(Number(id));
    if (!q || String(d.name).toLowerCase() !== q.name.toLowerCase()) continue;
    fill(q, { zone: d.zone ?? d.category, level: num(d.level), required: num(d.required), side: d.side, starts: d.starts, turnin: d.turnin, xp: num(d.xp), url: d.url });
    q.reputation = arr(d.reputation);
    for (const g of [d.giverID]) { const x = npcs.get(Number(g)); if (x) { pushUnique(q.starters, npcRef(x)); pushUnique(x.starts, questRef(q)); } }
    for (const g of [d.turninID]) { const x = npcs.get(Number(g)); if (x) { pushUnique(q.finishers, npcRef(x)); pushUnique(x.ends, questRef(q)); } }
    for (const rw of arr(d.rewards)) addReward(q, item(rw));
    for (const p of arr(d.previous)) { const pq = quests.get(Number(p)); if (pq) pushUnique(q.previous, questRef(pq)); }
    for (const n of arr(d.next)) { const nq = quests.get(Number(n)); if (nq) pushUnique(q.next, questRef(nq)); }
    if (!q.location && d.location && num(d.location.mapID)) q.location = { mapID: d.location.mapID, x: d.location.x, y: d.location.y, provider: "Cross-checked quest references" };
  }
  // Previous quests point forward too
  for (const q of quests.values()) for (const p of q.previous) { const pq = quests.get(Number(p.id)); if (pq) { p.name = pq.name; pushUnique(pq.next, questRef(q)); } }
  // A quest's start location: its giver's, when known
  for (const q of quests.values()) {
    if (q.location) continue;
    const s = q.starters.map((r) => npcs.get(Number(r.id))).find((x) => x?.location);
    if (s?.location) q.location = s.location;
  }

  // ---- Item sources from Forever KB
  for (const e of arr<Any[]>(B.edges)) {
    const it = items.get(Number(e[0]));
    if (e[1] === "q") {
      const q = quests.get(Number(e[2]));
      if (q) addReward(q, it ?? null);
    } else if (e[1] === "n") {
      const x = npcs.get(Number(e[2]));
      if (!it || !x) continue;
      if (e[3] === "vendor") {
        addSource(it, { type: "Vendor", ref: npcRef(x), note: "Community reference; check in game" });
        if (!x.sells.some((s) => s.item.id === String(it.id))) x.sells.push({ item: itemRef(it.id, it.name), note: null });
        x.vendor = true;
      } else {
        addSource(it, { type: "Drop", ref: npcRef(x), chance: num(e[4]) });
        x.drops.push({ item: itemRef(it.id, it.name), chance: num(e[4]), classic: false });
      }
    }
  }
  for (const e of arr<Any[]>(B.classicEdges)) {
    const it = items.get(Number(e[0]));
    const x = npcs.get(Number(e[2]));
    if (!it || !x || e[1] !== "n") continue;
    const vendor = e[3] === "vendor";
    addSource(it, { type: vendor ? "Vendor" : "Drop", ref: npcRef(x), classic: true, note: "Classic reference (WoW Forever Friends / CMaNGOS); check in Forever" });
    if (vendor) { if (!x.sells.some((s) => s.item.id === String(it.id))) x.sells.push({ item: itemRef(it.id, it.name), note: "Classic reference" }); }
    else x.drops.push({ item: itemRef(it.id, it.name), chance: null, classic: true });
  }
  const objects: Index["objects"] = new Map();
  for (const o of arr(B.objects)) objects.set(Number(o.id), { id: Number(o.id), name: o.name, zone: o.zone || null, items: [] });
  for (const e of arr<Any[]>(B.objectEdges)) {
    const it = items.get(Number(e[0]));
    const o = objects.get(Number(e[1]));
    if (!it || !o) continue;
    addSource(it, { type: "Object", ref: { kind: "object", id: String(o.id), name: o.name, sub: o.zone }, chance: num(e[2]) });
    o.items.push({ item: itemRef(it.id, it.name), chance: num(e[2]) });
  }
  for (const e of arr<Any[]>(B.containerEdges)) {
    const it = items.get(Number(e[0]));
    const box = items.get(Number(e[1]));
    if (!it || !box) continue;
    addSource(it, { type: "Container", ref: itemRef(box.id, box.name) });
    pushUnique(box.contains, itemRef(it.id, it.name));
  }
  for (const [id, r] of Object.entries(vendorStock ?? {})) {
    const v = r as Any;
    const x = npcs.get(Number(id));
    if (!x || String(v.name).toLowerCase() !== x.name.toLowerCase()) continue;
    for (const iid of arr(v.items)) {
      const it = items.get(Number(iid));
      if (!it) continue;
      addSource(it, { type: "Vendor", ref: npcRef(x), note: "WoW Forever community vendor reference; check current stock in game" });
      if (!x.sells.some((s) => s.item.id === String(it.id))) x.sells.push({ item: itemRef(it.id, it.name), note: null });
      x.vendor = true;
    }
  }

  // ---- Dungeons and bosses
  const dungeons = new Map<string, Dungeon>();
  for (const d of arr(IR.DUNGEONS)) {
    const key = String(d.key ?? d.name);
    const dRef: Ref = { kind: "dungeon", id: key, name: d.name };
    const dg: Dungeon = {
      key, name: d.name, short: d.short ?? null,
      level: d.minLevel ? `${d.minLevel}${d.maxLevel && d.maxLevel !== d.minLevel ? `–${d.maxLevel}` : ""}` : d.level ? String(d.level) : null,
      side: d.side ?? d.territory ?? null, zone: d.mapZone ?? d.area ?? null, description: d.description ?? null, raid: /raid/i.test(String(d.dataStatus ?? "")) || Number(d.maxLevel) >= 60 && /core|lair|ahn|naxx|blackwing|zul'gurub|hyjal/i.test(d.name),
      bosses: [], quests: [], trash: [],
    };
    for (const b of arr(d.bosses)) {
      const x = num(b.npcID) ? npc(b.npcID, b.name) : null;
      if (x) { x.boss = { dungeon: dRef }; x.zone = x.zone ?? d.name; }
      const loot: Ref[] = [];
      for (const l of arr(b.loot)) {
        const it = item(l.id, l.name);
        if (!it) continue;
        it.quality = it.quality ?? num(l.quality);
        it.slot = it.slot ?? l.slot ?? null;
        addSource(it, { type: "Boss", ref: x ? npcRef(x) : { kind: "dungeon", id: key, name: `${b.name} (${d.name})` }, note: d.name });
        if (x && !x.drops.some((dr) => dr.item.id === String(it.id))) x.drops.push({ item: itemRef(it.id, it.name), chance: null, classic: false });
        loot.push(itemRef(it.id, it.name));
      }
      dg.bosses.push({ name: b.name, npc: x ? npcRef(x) : null, loot });
    }
    for (const dq of arr(d.quests)) {
      const q = quest(dq.id, dq.name);
      if (!q) continue;
      fill(q, { level: num(dq.level), required: num(dq.required), side: dq.side, starts: dq.starts, turnin: dq.turnin, objective: dq.objective });
      q.dungeon = dRef;
      for (const rw of [...arr(dq.rewards), ...arr(dq.alsoRewards)]) addReward(q, item(rw.id, rw.name), !!dq.rewardChoice);
      if (!q.xp) q.xp = num(dq.liveXPFallback);
      dg.quests.push(questRef(q));
    }
    for (const l of arr(d.trashLoot)) { const it = item(l.id, l.name); if (it) { dg.trash.push(itemRef(it.id, it.name)); addSource(it, { type: "Drop", ref: dRef, note: "Dungeon trash" }); } }
    dungeons.set(key, dg);
  }

  // ---- Professions and recipes
  const recipes = new Map<string, Recipe>();
  const recipesByProfession = new Map<string, Recipe[]>();
  const merchant = new Map<string, number>();
  for (const m of arr(IR.MERCHANT_RECIPES)) merchant.set(`${m.profession}|${m.name}`, Number(m.cost));
  for (const [profession, list] of Object.entries(IR.PROFESSION_RECIPES ?? {})) {
    const out: Recipe[] = [];
    for (const r of arr(list)) {
      if (!r?.n) continue;
      const id = `${profession}:${r.s ?? r.n}`;
      const rRef: Ref = { kind: "recipe", id, name: r.n, sub: profession };
      const makes = item(r.i, r.n);
      const plan = item(r.ri, r.rn);
      const audit = favorAudited?.[String(r.ri)];
      const favorCost = num(audit?.cost) ?? merchant.get(`${profession}|${r.n}`) ?? null;
      const rec: Recipe = {
        id, profession, name: r.n, skill: num(r.req), category: r.cat ?? null, makes: makes ? itemRef(makes.id, makes.name) : null, plan: plan ? itemRef(plan.id, plan.name) : null,
        reagents: [], favorCost, trainerOnly: !r.ri,
      };
      for (const g of arr<Any[]>(r.r)) {
        const it = item(g[0], g[2]);
        if (!it) continue;
        rec.reagents.push({ item: itemRef(it.id, it.name), count: num(g[1]) ?? 1 });
        pushUnique(it.reagentFor, rRef);
      }
      if (makes) addSource(makes, { type: "Crafted", ref: rRef });
      if (plan) {
        addSource(plan, { type: "Teaches", ref: rRef });
        if (r.fav || favorCost != null || favorReports?.[String(r.ri)]) {
          const note = favorReports?.[String(r.ri)] ?? (favorCost != null ? `Costs ${favorCost} Merchant's Favor` : "Merchant's Favor recipe; cost not recorded");
          const caution = favorCautions?.[String(r.ri)];
          const vendorIds = new Set<number>([...arr(r.src?.v).map((v: Any) => Number(v?.[0])), ...arr(favorEvidence?.[String(r.ri)]).map(Number), ...arr(audit?.vendors).map(Number)]);
          for (const vid of vendorIds) {
            const v = favorVendors?.[String(vid)];
            if (!v) continue;
            const x = npc(vid, v[1]);
            if (!x) continue;
            x.vendor = true;
            fill(x, { zone: v[2] });
            if (!x.location && num(v[3]) && num(v[4]) != null) x.location = { mapID: v[3], x: v[4], y: v[5], provider: "Profession recipe vendor reference" };
            addSource(plan, { type: "Merchant's Favor", ref: npcRef(x), note: caution ? `${note}. ${caution}` : note, cost: favorCost != null ? `${favorCost} Favor` : null });
            if (!x.sells.some((s) => s.item.id === String(plan.id))) x.sells.push({ item: itemRef(plan.id, plan.name), note: favorCost != null ? `${favorCost} Merchant's Favor` : "Merchant's Favor" });
          }
          if (!vendorIds.size) addSource(plan, { type: "Merchant's Favor", ref: null, note, cost: favorCost != null ? `${favorCost} Favor` : null });
        }
      }
      recipes.set(id, rec);
      out.push(rec);
    }
    out.sort((a, b) => (a.skill ?? 0) - (b.skill ?? 0) || a.name.localeCompare(b.name));
    recipesByProfession.set(profession, out);
  }
  for (const e of arr<Any[]>(B.craftEdges)) {
    const rec = recipes.get(`${e[2]}:${e[1]}`);
    const it = items.get(Number(e[0]));
    if (rec && it) addSource(it, { type: "Crafted", ref: { kind: "recipe", id: rec.id, name: rec.name, sub: rec.profession } });
  }

  // ---- Reputations
  const factions = new Map<string, Faction>();
  const STANDING: Record<number, string> = { 4: "Neutral", 5: "Friendly", 6: "Honored", 7: "Revered", 8: "Exalted" };
  for (const f of arr(IR.ARMORY_REPUTATION)) {
    const id = String(f.id ?? f.n);
    const fRef: Ref = { kind: "faction", id, name: f.n };
    const fac: Faction = { id, name: f.n, status: num(f.st), vendors: [], rewards: [] };
    for (const v of arr<Any[]>(f.v)) {
      const x = npc(v[0], v[1]);
      if (!x) continue;
      x.vendor = true;
      fill(x, { zone: v[5] });
      const location = num(v[2]) ? { mapID: v[2], x: v[3], y: v[4], zone: v[5] } : null;
      if (!x.location && location) x.location = location;
      fac.vendors.push({ npc: npcRef(x), zone: v[5] ?? null, location });
    }
    for (const rw of arr(f.i)) {
      const g = (k: number) => (rw as Any)[k] ?? (rw as Any)[String(k)] ?? (Array.isArray(rw) ? rw[k - 1] : undefined);
      const it = item(g(1), g(2));
      if (!it) continue;
      const standing = STANDING[Number(g(6))] ?? null;
      fac.rewards.push({ item: itemRef(it.id, it.name), standing, type: g(7) ?? null, icon: null });
      addSource(it, { type: "Reputation", ref: fRef, standing });
      for (const vid of arr(g(8))) {
        const x = npcs.get(Number(vid));
        if (x && !x.sells.some((s) => s.item.id === String(it.id))) x.sells.push({ item: itemRef(it.id, it.name), note: standing ? `${f.n} ${standing}` : f.n });
      }
    }
    factions.set(id, fac);
  }

  // ---- Gear sets
  const sets = new Map<string, GearSet>();
  for (const s of arr(IR.ARMORY_SETS)) {
    const id = String(s.id ?? s.n);
    const sRef: Ref = { kind: "set", id, name: s.n };
    const set: GearSet = { id, name: s.n, group: s.g ?? null, section: s.sub ?? null, armor: s.arm ?? null, pieces: [], bonuses: [] };
    for (const p of arr<Any[]>(s.i)) {
      const it = item(p[0], p[1]);
      if (!it) continue;
      it.slot = it.slot ?? p[2] ?? null;
      it.quality = it.quality ?? num(p[3]);
      it.icon = it.icon ?? p[4] ?? null;
      set.pieces.push({ item: itemRef(it.id, it.name), slot: p[2] ?? null, icon: p[4] ?? null });
      pushUnique(it.sets, sRef);
    }
    set.pieces.sort((a, b) => SLOT_ORDER.indexOf(a.slot ?? "") - SLOT_ORDER.indexOf(b.slot ?? ""));
    for (const b of arr<Any[]>(s.b)) set.bonuses.push({ pieces: Number(b[0]), text: String(b[1]) });
    sets.set(id, set);
  }

  // ---- Library Books
  const books: Book[] = arr(IR.BOOKS).map((b) => {
    const it = item(b.itemId, b.name);
    return {
      id: String(b.itemId ?? b.name), name: b.name, itemId: it?.id ?? null, questId: num(b.questId), zone: b.zone ?? null, subzone: b.subzone ?? null, note: b.note ?? null,
      set: b.set ?? null, container: b.container ?? null, location: num(b.x) != null && b.zone && IR.MAP_IDS?.[b.zone] ? { mapID: IR.MAP_IDS[b.zone], x: b.x, y: b.y, zone: b.zone } : null,
    };
  });
  const bookTiers = arr(IR.BOOK_REWARD_TIERS).map((t) => ({
    quest: t.quest, questID: num(t.questID), books: t.books, req: num(t.req),
    items: arr<Any[]>(t.items).map((x) => {
      const it = item(x[0], x[1]);
      return { item: itemRef(it?.id ?? Number(x[0]), x[1]), quality: num(x[2]), note: x[3] ?? null };
    }),
  }));

  // ---- Hunter pets
  const families = new Map<string, PetFamily>();
  const abilities = new Map<string, PetAbility>();
  const tame = (b: Any, familyName: string, rare = false) => {
    if (!b?.name) return null;
    const x = num(b.npcID) ? npc(b.npcID, b.name) : null;
    if (!x) return null;
    fill(x, { zone: b.zone });
    if (!x.location && num(b.mapID) && num(b.x) != null) x.location = { mapID: b.mapID, x: b.x, y: b.y, zone: b.zone };
    x.tame = x.tame ?? { family: familyName, level: b.level != null ? String(b.level) : null, rare: false, note: null, teaches: [] };
    if (rare) x.tame.rare = true;
    if (b.why) x.tame.note = b.why;
    const fam = families.get(familyName);
    if (fam) pushUnique(fam.tames, npcRef(x));
    return x;
  };
  for (const f of arr(IR.PET_FAMILIES)) {
    families.set(f.name, {
      name: f.name, role: f.role ?? null, diet: arr<string>(f.diet), note: f.note ?? null, modifiers: f.modifiers ?? {}, icon: f.icon ?? null,
      abilities: arr<string>(f.abilities), trainerAbilities: arr<string>(f.trainer), tames: [],
    });
  }
  for (const f of arr(IR.PET_FAMILIES)) {
    for (const b of arr(f.tames)) tame(b, f.name);
    for (const b of arr(IR.PET_TAMES_EXTRA?.[f.name])) tame(b, f.name);
  }
  for (const b of arr(IR.PET_RARES)) tame(b, b.family, true);
  for (const a of arr(IR.PET_ABILITIES)) {
    const ab: PetAbility = { name: a.name, effect: a.effect ?? null, source: a.source ?? null, icon: a.icon ?? null, families: arr<string>(a.families), ranks: [] };
    for (const r of arr(a.ranks)) {
      const learnFrom: Ref[] = [];
      for (const b of arr(r.learnFrom)) {
        const x = tame(b, b.family);
        if (x) { pushUnique(learnFrom, npcRef(x)); x.tame?.teaches.push(`${a.name} rank ${r.rank}`); }
      }
      ab.ranks.push({ rank: Number(r.rank), level: num(r.level), tp: num(r.tp), desc: r.desc ?? null, learnFrom });
    }
    abilities.set(a.name, ab);
  }
  for (const f of families.values()) f.tames.sort((a, b) => (npcs.get(Number(a.id))?.level ?? 0) - (npcs.get(Number(b.id))?.level ?? 0));

  // ---- Class trainers
  const trainerSpells = new Map<string, TrainerSpell[]>();
  for (const [cls, list] of Object.entries(IR.TRAINER_SPELLS ?? {})) {
    trainerSpells.set(
      cls,
      arr<Any[]>(list)
        .map((s) => ({ level: Number(s[0]) || 1, spellId: Number(s[1]), name: String(s[2]), rank: Number(s[3]) || 0, raceMask: Number(s[4]) || 0, talent: !!s[5], icon: num(s[6]), quest: s[7] ? String(s[7]) : null }))
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name) || a.rank - b.rank)
    );
  }

  // Wowhead Forever describes the level-60 legendary as an item combination
  // (the addon said the same)
  const sulfuras = items.get(17182);
  if (sulfuras) {
    sulfuras.summary = "Combine the Eye of Sulfuras (Ragnaros, Molten Core) with a crafted Sulfuron Hammer.";
    for (const id of [17204, 17193]) { const p = items.get(id); if (p) addSource(sulfuras, { type: "Combined from", ref: itemRef(p.id, p.name) }); }
  }

  // The item list's "Crafted: Blacksmithing 320" is the recipe's difficulty,
  // not the skill it needs; the recipe itself knows that
  for (const it of items.values()) {
    const m = it.summary?.match(/^Crafted: (.+?) \d+/);
    if (!m) continue;
    const need = it.sources
      .map((s) => (s.type === "Crafted" && s.ref ? recipes.get(s.ref.id) : null))
      .find((r) => r?.profession === m[1] && r.skill)?.skill;
    if (need) it.summary = it.summary!.replace(/^Crafted: .+? \d+/, `Crafted: ${m[1]} ${need}`);
  }

  // Drops sorted by chance, sells by name
  for (const x of npcs.values()) {
    x.drops.sort((a, b) => (b.chance ?? -1) - (a.chance ?? -1));
    x.sells.sort((a, b) => a.item.name.localeCompare(b.item.name));
  }

  return {
    items, npcs, quests, objects, sets, factions, books, bookTiers, families, abilities, dungeons, recipes, recipesByProfession, trainerSpells,
    petTrainers: arr(IR.PET_TRAINERS), weaponTrainers: arr(IR.WEAPON_TRAINERS), weaponSkillNames: IR.WEAPON_SKILL_NAME ?? {},
    professionTrainers: IR.PROFESSION_TRAINERS ?? {}, favorGuide: arr(IR.FAVOR_GUIDE), generatedAt: B.generatedAt ?? null,
    zoneByMap: Object.fromEntries(Object.entries(IR.MAP_IDS ?? {}).map(([zone, id]) => [Number(id), zone])),
  };
}

export function encyclopedia(): Index {
  if (!INDEX) INDEX = build();
  return INDEX;
}

// ---- Lookups and search ---------------------------------------------------

export const hrefOf = (r: Ref) => `/encyclopedia/${r.kind}/${encodeURIComponent(r.id)}`;

export function search(query: string, limit = 60): Ref[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const E = encyclopedia();
  const out: { r: Ref; score: number }[] = [];
  const consider = (r: Ref) => {
    const n = r.name.toLowerCase();
    const at = n.indexOf(q);
    if (at < 0) return;
    out.push({ r, score: (n === q ? 0 : at === 0 ? 1 : 2) * 1000 + n.length });
  };
  for (const s of E.sets.values()) consider({ kind: "set", id: s.id, name: s.name, sub: s.armor });
  for (const f of E.factions.values()) consider({ kind: "faction", id: f.id, name: f.name });
  for (const d of E.dungeons.values()) consider({ kind: "dungeon", id: d.key, name: d.name });
  for (const f of E.families.values()) consider({ kind: "family", id: f.name, name: f.name, sub: "Pet family" });
  for (const a of E.abilities.values()) consider({ kind: "ability", id: a.name, name: a.name, sub: "Pet ability" });
  for (const b of E.books) consider({ kind: "book", id: b.id, name: b.name, sub: b.zone });
  for (const it of E.items.values()) consider({ kind: "item", id: String(it.id), name: it.name, sub: it.slot ?? it.itemClass });
  for (const x of E.npcs.values()) consider({ kind: "npc", id: String(x.id), name: x.name, sub: x.zone });
  for (const q2 of E.quests.values()) consider({ kind: "quest", id: String(q2.id), name: q2.name, sub: q2.zone });
  out.sort((a, b) => a.score - b.score || a.r.name.localeCompare(b.r.name));
  return out.slice(0, limit).map((x) => x.r);
}

// "Elwynn Forest 41.2, 65.8", for a location
export function placeText(l: Location | null | undefined, zone?: string | null): string | null {
  if (!l) return null;
  const z = l.zone ?? encyclopedia().zoneByMap[l.mapID] ?? zone ?? null;
  const at = `${Number(l.x).toFixed(1)}, ${Number(l.y).toFixed(1)}`;
  return z ? `${z} ${at}` : at;
}

export const QUALITY_CLASS: Record<number, string> = {
  0: "text-gray-400", 1: "text-gray-100", 2: "text-green-400", 3: "text-sky-400", 4: "text-purple-400", 5: "text-orange-400", 6: "text-amber-300",
};

export function qualityOf(id: string | number): number | null {
  return encyclopedia().items.get(Number(id))?.quality ?? null;
}
