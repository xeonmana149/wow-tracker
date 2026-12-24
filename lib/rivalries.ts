// Challenges between two players (2026-12-24, "start on the rivalries").
// Someone stakes a result of their own, and a friend has a few days to beat
// it. Pure rules, shared by the server (lib/rivalryStore.ts) and the page.

import { formatDuration } from "./runs";

export const KINDS = ["clear", "dps", "parse", "farm"] as const;
export type RivalKind = (typeof KINDS)[number];
export const KIND_NAME: Record<RivalKind, string> = { clear: "Dungeon time", dps: "Boss DPS", parse: "Raid parse", farm: "Farming rate" };
export const DAYS = [3, 7, 14] as const;
export const MAX_OPEN = 5;

// what: the place, the boss, "boss|dps" for a parse, "" for farming
export type Challenge = { id: string; to: string; kind: RivalKind; what: string; who: string; mark: number; at: number; end: number };
export type RivalFile = { v: 1; sent: Challenge[]; declined: string[] };

export type Try = { value: number; at: number; detail: string; href: string | null };
export type RivalState = "open" | "beaten" | "held" | "declined" | "unknown"; // unknown: the results couldn't be read
export type RivalRow = Challenge & { from: string; state: RivalState; best: Try | null };
// A result of yours you can stake, and who has already done better
export type Offer = { kind: RivalKind; what: string; who: string; value: number; beaten: string[] };
export type RivalView = { me: string; canPlay: boolean; players: { id: string; name: string }[]; rows: RivalRow[]; offers: Offer[]; parses: boolean };

export const beats = (kind: RivalKind, value: number, mark: number) => (kind === "clear" ? value < mark : value > mark);
export const topOf = (kind: RivalKind, list: Try[]) => list.reduce<Try | null>((a, b) => (!a || beats(kind, b.value, a.value) ? b : a), null);

export function judge(c: Challenge, tries: Try[] | null, declined: boolean, now: number): { state: RivalState; best: Try | null } {
  if (declined) return { state: "declined", best: null };
  if (!tries) return { state: "unknown", best: null };
  const best = topOf(c.kind, tries.filter((t) => t.at >= c.at && t.at <= c.end));
  if (best && beats(c.kind, best.value, c.mark)) return { state: "beaten", best };
  return { state: now > c.end ? "held" : "open", best };
}

export function say(kind: RivalKind, value: number): string {
  if (kind === "clear") return formatDuration(value);
  if (kind === "dps") return `${value.toLocaleString("en-US")} DPS`;
  if (kind === "parse") return `a ${Math.floor(value)} parse`;
  return `${Math.floor(value / 10000).toLocaleString("en-US")}g ${Math.floor((value % 10000) / 100)}s an hour`;
}
export const where = (c: Pick<Challenge, "kind" | "what">) =>
  c.kind === "farm" ? "farming" : c.kind === "clear" ? `in ${c.what}` : `on ${c.what.split("|")[0]}${c.what.endsWith("|hps") ? " (healing)" : ""}`;

const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const n = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function cleanFile(raw: unknown): RivalFile {
  if (raw === null) return { v: 1, sent: [], declined: [] };
  const f = raw as RivalFile;
  if (f?.v !== 1 || !Array.isArray(f.sent) || !Array.isArray(f.declined)) throw new Error("rivalry file is damaged");
  return {
    v: 1,
    sent: f.sent.filter((c) => c && text(c.id, 60) && text(c.to, 60) && KINDS.includes(c.kind) && text(c.what, 120) && text(c.who, 60) && n(c.mark) && n(c.at) && n(c.end)),
    declined: f.declined.filter((d) => text(d, 60)),
  };
}
