// Server-only. Challenges, one small file per account in the market bucket
// (rivalries/<user id>.json): the ones they sent, and the ones sent to them
// that they turned down. How each is going is worked out from the runs,
// parses and farming trips every time, so a late sync still counts.

import "server-only";
import { randomUUID } from "node:crypto";
import { bossKills, competitionData, type Char, type WeekData } from "./competitions";
import { tripsFor } from "./farmStore";
import { farmSecs, MIN_SECS, perHour } from "./farming";
import { getJsonOrThrow, putJson } from "./marketStore";
import { loadBestParses } from "./parseBoard";
import { beats, cleanFile, judge, KIND_NAME, MAX_OPEN, topOf, type Challenge, type Offer, type RivalFile, type RivalKind, type RivalRow, type RivalView, type Try } from "./rivalries";
import { clearsByPlace } from "./runRecords";
import { formatDuration } from "./runs";

const file = (user: string) => `rivalries/${user}.json`;
const read = async (user: string) => cleanFile(await getJsonOrThrow(file(user)));
const low = (s: string) => s.trim().toLowerCase();
const KEEP = 40;

type Parses = Awaited<ReturnType<typeof loadBestParses>>["all"];
type Data = WeekData & { parses: Parses | null };

const runLink = (id: string, who: string) => `/runs?run=${id}&player=${encodeURIComponent(who)}`;
const mine = (d: Data, user: string) => d.chars.filter((c) => c.user === user);

// Everything a player has done of one kind, by what it was done on.
// `without`: leave out runs this player was in too.
function results(d: Data, user: string, kind: Exclude<RivalKind, "farm">, without?: string): Map<string, (Try & { who: string })[]> | null {
  const out = new Map<string, (Try & { who: string })[]>();
  const add = (what: string, t: Try & { who: string }) => void out.set(what, [...(out.get(what) ?? []), t]);
  const chars = mine(d, user);
  const byName = new Map(d.chars.map((c) => [low(c.name), c] as const));
  if (kind === "clear") {
    for (const [place, runs] of clearsByPlace(d.runs))
      for (const r of runs) {
        const here: Char[] = r.data.group.flatMap((p) => byName.get(low(p.name)) ?? []);
        const me = here.find((c) => c.user === user);
        if (!me || (without && here.some((c) => c.user === without))) continue;
        add(place, { value: r.duration_s, at: Date.parse(r.started_at) / 1000, detail: `${me.name}, ${formatDuration(r.duration_s)}`, href: runLink(r.id, me.name), who: me.name });
      }
  } else if (kind === "dps") {
    for (const c of chars)
      for (const [boss, kills] of bossKills(d.runs, c, Infinity))
        for (const k of kills) add(boss, { value: Math.round(k.dps), at: k.t, detail: `${c.name} in ${k.run.instance}`, href: runLink(k.run.id, c.name), who: c.name });
  } else {
    if (!d.parses) return null;
    const names = new Set(chars.map((c) => low(c.name)));
    for (const p of d.parses) if (names.has(low(p.player))) add(`${p.boss}|${p.metric}`, { value: p.percent, at: p.at, detail: `${p.player} in ${p.location}`, href: runLink(p.runId, p.player), who: p.player });
  }
  return out;
}

async function farmTries(user: string): Promise<(Try & { who: string })[]> {
  return (await tripsFor(user))
    .filter((t) => farmSecs(t) >= MIN_SECS)
    .map((t) => ({ value: perHour(t.v, farmSecs(t)), at: t.t, detail: [t.who, t.zone].filter(Boolean).join(" in "), href: null, who: t.who ?? "" }));
}

async function load(): Promise<Data> {
  const [d, p] = await Promise.all([competitionData(), loadBestParses().catch((e) => (console.error("rivalry parses:", e), null))]);
  return { ...d, parses: p?.all ?? null };
}

async function files(d: Pick<WeekData, "players">): Promise<Map<string, RivalFile>> {
  return new Map(await Promise.all(d.players.map(async (p) => [p.id, await read(p.id)] as const)));
}

function offersOf(d: Data, me: string, farm: Try[]): Offer[] {
  const out: Offer[] = [];
  for (const kind of ["clear", "dps", "parse"] as const) {
    const own = results(d, me, kind);
    if (!own) continue;
    const others = d.players.filter((p) => p.id !== me).map((p) => ({ id: p.id, r: results(d, p.id, kind)! }));
    for (const [what, list] of own) {
      const top = topOf(kind, list) as Try & { who: string };
      if (!top.value) continue;
      out.push({ kind, what, who: top.who, value: top.value, beaten: others.filter((o) => (o.r.get(what) ?? []).some((t) => beats(kind, t.value, top.value))).map((o) => o.id) });
    }
  }
  const best = topOf("farm", farm) as (Try & { who: string }) | null;
  if (best?.value) out.push({ kind: "farm", what: "", who: best.who, value: best.value, beaten: [] });
  return out.sort((a, b) => a.what.localeCompare(b.what));
}

export async function rivalView(me: string): Promise<RivalView> {
  const d = await load();
  const players = d.players.map((p) => ({ id: p.id, name: p.name }));
  if (!players.some((p) => p.id === me)) return { me, canPlay: false, players: [], rows: [], offers: [], parses: true };
  const [all, farm] = await Promise.all([files(d), farmTries(me).catch(() => [])]);
  const now = Date.now() / 1000;
  const rows = await Promise.all(
    [...all].flatMap(([from, f]) =>
      f.sent
        // Farming rates are only for the two of them
        .filter((c) => all.has(c.to) && (c.kind !== "farm" || from === me || c.to === me))
        .map(async (c): Promise<RivalRow> => {
          const tries = c.kind === "farm" ? await farmTries(c.to).catch(() => null) : results(d, c.to, c.kind, c.kind === "clear" ? from : undefined);
          const list = tries && (Array.isArray(tries) ? tries : tries.get(c.what) ?? []);
          return { ...c, from, ...judge(c, list, all.get(c.to)!.declined.includes(c.id), now) };
        })
    )
  );
  return { me, canPlay: true, players, rows: rows.sort((a, b) => b.at - a.at), offers: offersOf(d, me, farm), parses: d.parses !== null };
}

// Someone's best result of one kind, for a brag card
export async function bestOf(user: string, kind: Exclude<RivalKind, "farm">, what: string): Promise<{ char: Char; value: number; at: number } | null> {
  const c = await competitionData();
  if (!c.players.some((p) => p.id === user)) return null;
  const d: Data = { ...c, parses: kind === "parse" ? (await loadBestParses()).all : null };
  const top = topOf(kind, results(d, user, kind)?.get(what) ?? []) as (Try & { who: string }) | null;
  const char = top && mine(d, user).find((x) => low(x.name) === low(top.who));
  return top && char ? { char, value: top.value, at: top.at } : null;
}

// Just what's been sent to someone and is still running, for notifications
export async function rivalsFor(me: string, players: { id: string; name: string }[]) {
  if (!players.some((p) => p.id === me)) return [];
  const now = Date.now() / 1000;
  const [own, ...rest] = await Promise.all([read(me), ...players.filter((p) => p.id !== me).map(async (p) => (await read(p.id)).sent.map((c) => ({ ...c, name: p.name })))]);
  return rest.flat().filter((c) => c.to === me && c.end > now && !own.declined.includes(c.id));
}

export async function challenge(me: string, to: string, kind: RivalKind, what: string, days: number): Promise<string | null> {
  const d = await load();
  if (to === me || ![me, to].every((id) => d.players.some((p) => p.id === id))) return "Pick someone on the site to challenge.";
  const offer = offersOf(d, me, kind === "farm" ? await farmTries(me) : []).find((o) => o.kind === kind && o.what === what);
  if (!offer) return `You don't have a result for that ${KIND_NAME[kind].toLowerCase()} yet.`;
  if (offer.beaten.includes(to)) return "They've already done better than that.";
  const f = await read(me);
  const now = Math.floor(Date.now() / 1000);
  const open = f.sent.filter((c) => c.end > now);
  if (open.some((c) => c.to === to && c.kind === kind && c.what === what)) return "You've already challenged them to that.";
  if (open.length >= MAX_OPEN) return `You can have ${MAX_OPEN} challenges running. Withdraw one first.`;
  const c: Challenge = { id: randomUUID(), to, kind, what, who: offer.who, mark: offer.value, at: now, end: now + days * 86400 };
  await putJson(file(me), { ...f, sent: [c, ...f.sent].slice(0, KEEP) });
  return null;
}

// The one who sent it takes it back; the one it was sent to turns it down
export async function drop(me: string, id: string): Promise<string | null> {
  const f = await read(me);
  const now = Date.now() / 1000;
  const own = f.sent.find((c) => c.id === id);
  if (own) {
    if (own.end <= now) return "That one's already over.";
    const row = (await rivalView(me)).rows.find((r) => r.id === id);
    if (row?.state === "beaten") return "They've already beaten it.";
    await putJson(file(me), { ...f, sent: f.sent.filter((c) => c.id !== id) });
    return null;
  }
  const row = (await rivalView(me)).rows.find((r) => r.id === id);
  if (!row || row.to !== me) return "That challenge isn't there any more.";
  if (row.state !== "open" && row.state !== "unknown") return "That one's already over.";
  await putJson(file(me), { ...f, declined: [id, ...f.declined].slice(0, 200) });
  return null;
}
