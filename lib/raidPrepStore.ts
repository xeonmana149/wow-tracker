// Server-only. Planned raids and everyone's answers: one small file per
// account in the market bucket (raid-prep/<user id>.json). The people are the
// accounts in the Group Planner.

import "server-only";
import type { ListKind } from "./bisSlots";
import { randomUUID } from "node:crypto";
import { cleanAttune, onyxia, ONYXIA } from "./attunements";
import { logPlaces } from "./collectionLog";
import { plannerData } from "./goals";
import type { Person } from "./goalTypes";
import { getJsonOrThrow, putJson } from "./marketStore";
import { cleanAnswer, cleanFile, cleanPlan, goodTime, listed, MAX_PLANS, missingEnchants, type Check, type Going, type PlanView, type PrepFile, type PrepView, type Worn } from "./raidPrep";
import { reviewRuns, type ReviewRun } from "./runReview";
import { supabase } from "./supabase";

const file = (user: string) => `raid-prep/${user}.json`;
const read = async (user: string) => cleanFile(await getJsonOrThrow(file(user)));
const now = () => Math.floor(Date.now() / 1000);
const start = (r: ReviewRun) => Date.parse(r.started_at) / 1000;
const inGroup = (r: ReviewRun, name: string) => r.data.group.some((g) => g.name?.toLowerCase() === name.toLowerCase());

export type Fail = "not-allowed" | "no-place" | "bad-time" | "too-many" | "gone" | "bad";

// Every level 60 account and its characters
async function accounts(kind: ListKind = "prebis") {
  const by = new Map<string, { name: string; people: Person[] }>();
  for (const p of (await plannerData(kind)).people) {
    if (!p.userId) continue;
    const a = by.get(p.userId) ?? { name: p.owner, people: [] };
    a.people.push(p);
    by.set(p.userId, a);
  }
  return by;
}

const raids = () => logPlaces().filter((p) => p.raid).map((p) => p.name);

// `brief` leaves out the gear and run checks, for the dashboard line
export async function prepView(user: string, brief = false, kind: ListKind = "prebis"): Promise<PrepView> {
  const who = await accounts(kind);
  const mine = who.get(user);
  if (!mine) return { me: user, canPlan: false, characters: [], places: [], plans: [] };
  const ids = [...who.keys()];
  const files = await Promise.all(ids.map(read));
  const t = now();
  const plans = files.flatMap((f, i) => f.plans.filter((p) => listed(p, t)).map((p) => ({ p, by: ids[i] }))).sort((a, b) => a.p.at - b.p.at);
  const all = [...who.values()].flatMap((a) => a.people);
  const answersOf = (id: string) => files.flatMap((f, i) => {
    const a = f.answers[id];
    const person = a && all.find((p) => p.id === a.character && p.userId === ids[i]);
    return person ? [{ a, person, user: ids[i] }] : [];
  });

  const used = [...new Set(plans.flatMap(({ p }) => answersOf(p.id).map((x) => x.person.id)))];
  const needsKey = !brief && plans.some(({ p }) => p.place === ONYXIA);
  const [gear, runs, keys] = await Promise.all([
    brief || !used.length ? null : supabase.from("equipped_gear").select("character_id, slot, item_link, tooltip").in("character_id", used),
    brief || !plans.length ? [] : reviewRuns().catch((): ReviewRun[] => []),
    needsKey && used.length ? supabase.from("characters").select("id, faction, attune:pvp->attune").in("id", used) : null,
  ]);
  if (keys?.error) console.error("raid prep attunements:", keys.error.message);
  const attuned = (id: string, place: string): Check["attuned"] => {
    if (place !== ONYXIA) return null;
    const row = (keys?.data ?? []).find((k) => k.id === id);
    const data = cleanAttune(row?.attune);
    if (!data) return "unknown";
    const a = onyxia(data, row?.faction);
    return !a.attuned ? "no" : a.amulet === "bags" ? "yes" : a.amulet === "bank" ? "bank" : "lost";
  };
  if (gear?.error) console.error("raid prep gear:", gear.error.message);
  const worn = (gear?.data ?? []) as (Worn & { character_id: string })[];

  const check = (person: Person, place: string): Check => {
    const mineWorn = worn.filter((g) => g.character_id === person.id);
    const last = runs.filter((r) => r.instance === place && inGroup(r, person.name)).sort((a, b) => start(b) - start(a))[0];
    return {
      noEnchant: missingEnchants(mineWorn),
      gearKnown: mineWorn.some((g) => g.item_link),
      loot: person.goals.filter((g) => g.at?.place === place).map((g) => ({ id: g.itemId, name: g.name, color: g.color, boss: g.at!.boss })),
      lootFrom: person.from,
      last: last ? { t: start(last), kills: last.bosses_killed } : null,
      attuned: attuned(person.id, place),
    };
  };

  return {
    me: user,
    canPlan: true,
    characters: mine.people.map((p) => ({ id: p.id, name: p.name, canBe: p.canBe, role: p.roles[0] })),
    places: raids(),
    plans: plans.map(({ p, by }): PlanView => {
      const answers = answersOf(p.id);
      // The run that was logged on the night, by anyone who was coming
      const run = runs.find((r) => r.instance === p.place && start(r) > p.at - 2 * 3600 && start(r) < p.at + 8 * 3600 && answers.some((x) => inGroup(r, x.person.name)));
      return {
        ...p,
        by: who.get(by)!.name,
        mine: by === user,
        answers: answers.map(({ a, person, user: u }): Going => ({ ...a, user: u, owner: person.owner, name: person.name, cls: person.cls, check: brief ? null : check(person, p.place) })),
        quiet: ids.filter((id) => !answers.some((x) => x.user === id)).map((id) => who.get(id)!.name),
        run: run ? { id: run.id, character: run.character_id } : null,
      };
    }),
  };
}

// Saves without raids and answers nobody can see any more
async function save(user: string, f: PrepFile, live: Set<string>) {
  const t = now();
  const plans = f.plans.filter((p) => listed(p, t));
  const keep = new Set([...plans.map((p) => p.id), ...live]);
  await putJson(file(user), { plans, answers: Object.fromEntries(Object.entries(f.answers).filter(([id]) => keep.has(id))) });
}

async function group(user: string) {
  const who = await accounts();
  if (!who.has(user)) return null;
  const ids = [...who.keys()];
  const files = await Promise.all(ids.map(read));
  const t = now();
  const plans = files.flatMap((f) => f.plans.filter((p) => listed(p, t)));
  return { people: who.get(user)!.people, mine: files[ids.indexOf(user)], plans, live: new Set(plans.map((p) => p.id)) };
}

export async function addRaid(user: string, b: { place?: unknown; at?: unknown; note?: unknown }): Promise<"ok" | Fail> {
  const g = await group(user);
  if (!g) return "not-allowed";
  if (typeof b.place !== "string" || !raids().includes(b.place)) return "no-place";
  if (!goodTime(b.at, now())) return "bad-time";
  if (g.mine.plans.filter((p) => p.at > now()).length >= MAX_PLANS) return "too-many";
  const plan = cleanPlan({ id: randomUUID(), place: b.place, at: b.at, note: b.note })!;
  await save(user, { ...g.mine, plans: [...g.mine.plans, plan] }, g.live);
  return "ok";
}

export async function moveRaid(user: string, id: unknown, at: unknown): Promise<"ok" | Fail> {
  const g = await group(user);
  if (!g) return "not-allowed";
  if (!g.mine.plans.some((p) => p.id === id)) return "gone";
  if (!goodTime(at, now())) return "bad-time";
  await save(user, { ...g.mine, plans: g.mine.plans.map((p) => (p.id === id ? { ...p, at: Math.floor(at) } : p)) }, g.live);
  return "ok";
}

export async function dropRaid(user: string, id: unknown): Promise<"ok" | Fail> {
  const g = await group(user);
  if (!g) return "not-allowed";
  if (!g.mine.plans.some((p) => p.id === id)) return "gone";
  await save(user, { ...g.mine, plans: g.mine.plans.filter((p) => p.id !== id) }, g.live);
  return "ok";
}

export async function answerRaid(user: string, id: unknown, raw: unknown): Promise<"ok" | Fail> {
  const g = await group(user);
  if (!g) return "not-allowed";
  const plan = g.plans.find((p) => p.id === id);
  if (!plan) return "gone";
  const a = cleanAnswer(raw);
  const person = a && g.people.find((p) => p.id === a.character);
  if (!a || !person || !person.canBe.includes(a.role)) return "bad";
  await save(user, { ...g.mine, answers: { ...g.mine.answers, [plan.id]: { ...a, at: plan.at } } }, g.live);
  return "ok";
}
