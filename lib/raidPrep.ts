// Planned raids (2026-12-24, from the site review): who's coming, as what,
// and what's still missing. Pure rules, shared by the server
// (lib/raidPrepStore.ts) and the Raid Prep page.
import type { Role } from "./runRole";

export type RaidPlan = { id: string; place: string; at: number; note: string }; // at = unix seconds
export type Coming = "yes" | "maybe" | "no";
export type Answer = {
  coming: Coming;
  character: string; // character id
  role: Role;
  supplies: boolean; // consumables ready
  locked: boolean; // already saved to this raid
  logs: boolean; // will record the combat log
  at: number; // the start time they answered for
};
// One file per account, so two people answering at once can't overwrite each other
export type PrepFile = { plans: RaidPlan[]; answers: Record<string, Answer> };

export type Check = {
  noEnchant: string[]; // slots
  gearKnown: boolean;
  loot: { id: number; name: string; color: string | null; boss: string | null }[];
  lootFrom: "list" | "set" | null;
  last: { t: number; kills: number } | null; // last logged run there
  attuned: "yes" | "bank" | "lost" | "no" | "unknown" | null; // null = this raid needs none
};
export type Going = Answer & { user: string; owner: string; name: string; cls: string; check: Check | null };
export type PlanView = RaidPlan & { by: string; mine: boolean; answers: Going[]; quiet: string[]; run: { id: string; character: string } | null };
export type Choice = { id: string; name: string; canBe: Role[]; role: Role };
export type PrepView = { me: string; canPlan: boolean; characters: Choice[]; places: string[]; plans: PlanView[] };

export const MAX_PLANS = 5;
export const MAX_NOTE = 200;
const DAY = 86400;
export const KEEP = 7 * DAY; // how long a raid stays listed afterwards

const ROLES: Role[] = ["tank", "healer", "dps"];

export function cleanAnswer(raw: unknown): Answer | null {
  const a = raw as Answer | null;
  if (!a || typeof a !== "object" || !["yes", "maybe", "no"].includes(a.coming) || typeof a.character !== "string" || !ROLES.includes(a.role)) return null;
  return { coming: a.coming, character: a.character, role: a.role, supplies: a.supplies === true, locked: a.locked === true, logs: a.logs === true, at: Number(a.at) || 0 };
}

export function cleanPlan(raw: unknown): RaidPlan | null {
  const p = raw as RaidPlan | null;
  if (!p || typeof p !== "object" || typeof p.id !== "string" || typeof p.place !== "string" || !Number.isFinite(p.at)) return null;
  return { id: p.id, place: p.place, at: Math.floor(p.at), note: typeof p.note === "string" ? p.note.trim().slice(0, MAX_NOTE) : "" };
}

export function cleanFile(raw: unknown): PrepFile {
  if (raw === null) return { plans: [], answers: {} };
  const f = raw as PrepFile;
  // Never treat a file that makes no sense as an empty one and save over it
  if (typeof f !== "object" || !Array.isArray(f.plans) || !f.answers || typeof f.answers !== "object") throw new Error("raid prep file isn't readable");
  return {
    plans: f.plans.map(cleanPlan).filter((p) => p !== null),
    answers: Object.fromEntries(Object.entries(f.answers).flatMap(([id, a]) => { const c = cleanAnswer(a); return c ? [[id, c]] : []; })),
  };
}

export const listed = (p: RaidPlan, now: number) => p.at > now - KEEP;
export const goodTime = (at: unknown, now: number): at is number => typeof at === "number" && Number.isFinite(at) && at > now - 3600 && at < now + 90 * DAY;

// Slots Forever has enchants for, on what's worn. Nothing can go on an item
// that's only held in the off hand.
const ENCHANT_SLOTS = ["Neck", "Back", "Chest", "Wrists", "Hands", "Feet", "Main Hand", "Off Hand"];
export type Worn = { slot: string; item_link: string | null; tooltip: unknown };
export function missingEnchants(gear: Worn[]): string[] {
  return ENCHANT_SLOTS.filter((slot) => {
    const g = gear.find((x) => x.slot === slot);
    const m = g && /item:\d+:(\d*)/.exec(g.item_link ?? "");
    if (!g || !m || (m[1] && m[1] !== "0")) return false;
    return !(slot === "Off Hand" && /held in off/i.test(JSON.stringify(g.tooltip ?? "")));
  });
}

// What the group should sort out before it starts, most serious first
export function toSort(p: Pick<PlanView, "at" | "answers" | "quiet">): string[] {
  const going = p.answers.filter((a) => a.coming === "yes");
  const names = (l: Going[]) => l.map((a) => a.name).join(", ");
  const out: string[] = [];
  const locked = going.filter((a) => a.locked);
  if (locked.length) out.push(`${names(locked)} ${locked.length === 1 ? "is" : "are"} already locked to this raid.`);
  if (going.length) {
    const none = (["tank", "healer"] as const).filter((r) => !going.some((a) => a.role === r));
    if (none.length) out.push(`No ${none.join(" or ")} from your group yet.`);
    if (!going.some((a) => a.logs)) out.push("Nobody has offered to log it.");
  }
  const shut = going.filter((a) => a.check?.attuned === "no");
  if (shut.length) out.push(`Not attuned: ${names(shut)}.`);
  const amulet = going.filter((a) => a.check?.attuned === "bank" || a.check?.attuned === "lost");
  if (amulet.length) out.push(`Drakefire Amulet not in their bags: ${names(amulet)}.`);
  const dry = going.filter((a) => !a.supplies);
  if (dry.length) out.push(`Consumables not ready: ${names(dry)}.`);
  const bare = going.filter((a) => a.check?.noEnchant.length);
  if (bare.length) out.push(`Missing enchants: ${names(bare)}.`);
  const stale = p.answers.filter((a) => a.at !== p.at);
  if (stale.length) out.push(`Answered before the time changed: ${names(stale)}.`);
  if (p.quiet.length) out.push(`No answer yet from ${p.quiet.join(", ")}.`);
  return out;
}
