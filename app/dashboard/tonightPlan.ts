// Tonight's suggestions (2026-12-24): what's worth doing in the time you
// have, for what you want out of it. Plain rules over data the site already
// has. Nothing is guessed: a time comes from logged runs or saved trips, and
// where there's neither it says so.
import { farmSecs, MIN_SECS, perHour, type FarmView } from "../../lib/farming";
import type { Goal, Person, PlannerData } from "../../lib/goalTypes";
import type { PrepView } from "../../lib/raidPrep";
import { standings, type VoteView } from "../../lib/runVotes";
import { plannerHref } from "../GoalNext";
import { options, type Option } from "../planner/planning";
import type { DashboardData, DashboardParse } from "./types";

export const TIMES = [
  { minutes: 30, name: "30 min" },
  { minutes: 60, name: "60 min" },
  { minutes: 120, name: "2 hours" },
  { minutes: 300, name: "All night" },
] as const;
export const WANTS = [
  { id: "any", name: "Anything" },
  { id: "gear", name: "Upgrade gear" },
  { id: "gold", name: "Make gold" },
  { id: "parses", name: "Improve parses" },
  { id: "friends", name: "Play with friends" },
] as const;
export type Want = (typeof WANTS)[number]["id"];

export type Idea = {
  key: string;
  title: string;
  why: string;
  secs: number | null; // null = nothing to go by
  quick: boolean; // a stop in town, not an activity
  long: boolean; // more time than you have
  gain: string;
  copper: number | null; // the gold in it, for the time you have
  estimate: boolean;
  href: string | null;
  link: string;
};
type Scored = Idea & { score: number };

export type TonightInput = {
  me: Person;
  data: PlannerData;
  minutes: number;
  farm: FarmView | null;
  market: DashboardData["market"];
  parse: DashboardParse | null;
  votes: VoteView | null;
  raids: PrepView | null;
  now: number; // unix seconds
};

const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const pct = (c: number) => `${c >= 10 ? Math.round(c) : +c.toFixed(1)}%`;
export const gold = (c: number) => {
  const g = Math.floor(c / 10000);
  const s = Math.floor((c % 10000) / 100);
  return g >= 100 ? `${g.toLocaleString("en-US")}g` : g ? `${g}g${s ? ` ${s}s` : ""}` : `${s}s`;
};
const best = (l: Scored[]) => l.sort((a, b) => Number(a.long) - Number(b.long) || b.score - a.score);
const MAX_RUNS = 4;
const BETWEEN = 600; // to sell up, repair and go in again

/* ---------- Dungeons and raids ---------- */

function run(o: Option, i: TonightInput, wants: string[]): { idea: Omit<Scored, "score" | "gain">; expected: number; gain: string; others: number } {
  const have = i.minutes * 60;
  const one = o.stats?.median ?? null;
  // A raid locks for the week, so only a dungeon can be run again
  const n = !one || o.raid ? 1 : Math.min(MAX_RUNS, 1 + Math.max(0, Math.floor((have - one) / (one + BETWEEN))));
  const me = o.helps.find((h) => h.person.id === i.me.id);
  const mine = me?.goals ?? [];
  const step = me?.step ?? null;
  const others = o.helps.filter((h) => h.person.id !== i.me.id);
  const drops = mine.filter((g) => g.at?.chance);
  const atLeastOne = 100 * (1 - drops.reduce((p, g) => p * (1 - g.at!.chance! / 100) ** n, 1));
  const quests = mine.filter((g) => g.at?.quest);
  const unknown = mine.filter((g) => !g.at?.chance && !g.at?.quest);
  const gain = [
    step ? (step.last ? "The last step of your Onyxia attunement" : `Your next Onyxia attunement step, ${step.name}`) : "",
    drops.length === 1 ? `${pct(atLeastOne)} chance ${drops[0].name} drops` : drops.length ? `${pct(atLeastOne)} chance at least one of your ${drops.length} items drops` : "",
    quests.length ? `${list(quests.map((g) => g.name))} from a quest` : "",
    !drops.length && !quests.length && unknown.length ? `${list(unknown.map((g) => g.name))} can drop` : "",
  ].filter(Boolean);
  const why = [
    step?.todo ?? "",
    others.map((h) => `${h.person.owner} needs ${list([...h.goals.map((g) => g.name), ...(h.step ? ["an Onyxia attunement step"] : [])])}.`).join(" "),
    wants.length ? `${list(wants)} voted for it tonight.` : "",
    one ? `Usually ${o.stats!.timed === 1 ? "this long, from 1 logged run" : `this long, from ${o.stats!.timed} logged runs`}.` : "No full run logged yet, so no idea how long it takes.",
  ].filter(Boolean);
  return {
    idea: {
      key: `run|${o.place}`, title: n > 1 ? `${o.place}, ${n} runs` : o.place, why: why.join(" "),
      secs: one ? one * n : null, quick: false, long: !!one && one > have, copper: null, estimate: false,
      href: plannerHref(o.place), link: "Plan it",
    },
    expected: drops.reduce((s, g) => s + (g.at!.chance! / 100) * n, 0) + quests.length + (step ? 1 : 0) + unknown.length * 0.05,
    gain: gain.join(", "),
    others: others.length,
  };
}

function runs(i: TonightInput): { gear: Scored[]; friends: Scored[] } {
  const all = [...options(i.data, i.data.people, 90, "dungeons"), ...options(i.data, i.data.people, 90, "raids")];
  const said = i.votes ? standings(i.votes) : [];
  // Voted for, though nobody's list needs anything there
  for (const s of said)
    if (!all.some((o) => o.place === s.place))
      all.push({ place: s.place, guide: "", raid: !!i.raids?.places?.includes(s.place), stats: i.data.places.find((p) => p.place === s.place) ?? null, helps: [], contested: [], fit: "unknown" });
  const gear: Scored[] = [];
  const friends: Scored[] = [];
  for (const o of all) {
    const v = said.find((s) => s.place === o.place);
    const r = run(o, i, v?.want ?? []);
    const mine = o.helps.find((h) => h.person.id === i.me.id);
    if (mine?.goals.length) gear.push({ ...r.idea, gain: r.gain, score: r.expected });
    if (r.others || v?.want.length || mine?.step)
      friends.push({ ...r.idea, gain: r.gain || (r.others ? `Helps ${list(o.helps.map((h) => h.person.owner))}` : "What the group wants"), score: (v?.want.length ?? 0) * 10 + (v?.help.length ?? 0) * 4 + o.helps.length * 3 + Math.min(1, r.expected) });
  }
  return { gear, friends };
}

/* ---------- Gold ---------- */

type Rate = { place: string; rate: number; from: string };
function farmRates(farm: FarmView | null): Rate[] {
  if (!farm) return [];
  const trips = (n: number) => `${n} saved ${n === 1 ? "trip" : "trips"}`;
  const out: Rate[] = farm.places.flatMap((p) => (p.rate && p.place !== "Unknown" ? [{ place: p.route ? `${p.place}, ${p.route}` : p.place, rate: p.rate, from: `your ${trips(p.counted)}` }] : []));
  for (const o of farm.open)
    if (o.zone && farmSecs(o) >= MIN_SECS && !out.some((r) => r.place.startsWith(o.zone!))) out.push({ place: o.zone, rate: perHour(o.v, farmSecs(o)), from: "one session you haven't saved" });
  for (const f of farm.friends) if (!out.some((r) => r.place.startsWith(f.place))) out.push({ place: f.place, rate: f.rate, from: `${f.player}'s ${trips(f.trips)}` });
  return out.sort((a, b) => b.rate - a.rate);
}

const WORTH = 10000; // a vendor deal under 1g isn't worth the walk
const town = { secs: null, quick: true, long: false } as const;

function money(i: TonightInput, rates: Rate[]): Scored[] {
  const out: Scored[] = rates.slice(0, 3).map((r) => {
    const copper = Math.round((r.rate * i.minutes) / 60);
    return { key: `farm|${r.place}`, title: `Farm ${r.place}`, why: `About ${gold(r.rate)} an hour, from ${r.from}.`, secs: i.minutes * 60, quick: false, long: false, gain: `About ${gold(copper)}`, copper, estimate: true, href: "/farming", link: "Farming", score: copper };
  });
  for (const d of (i.market?.vendor ?? []).filter((x) => x.profit >= WORTH))
    out.push({ ...town, key: `vendor|${d.item.id}`, title: `Buy ${d.qty.toLocaleString("en-US")} ${d.item.name} and vendor them`, why: `Listed for ${gold(d.cost)} in all, less than a vendor pays.${d.old ? " That vendor price is old, so check it in game first." : ""}`, gain: d.old ? `About ${gold(d.profit)}` : gold(d.profit), copper: d.profit, estimate: !!d.old, href: `/auction/item/${d.item.id}`, link: "See prices", score: d.old ? d.profit / 2 : d.profit });
  // A sale isn't certain, so something you make counts for half. Buying low
  // and hoping always comes last, however good it looks: it risks the gold
  // you have on a guess at what sells.
  for (const c of i.me.crafts.filter((x) => x.cost <= i.me.gold).slice(0, 2))
    out.push({ ...town, key: `craft|${c.recipeId}`, title: `Make ${c.name} to sell`, why: `Materials ${gold(c.cost)} each. About ${c.perDay >= 1 ? Math.round(c.perDay) : "less than 1"} ${c.perDay >= 1.5 || c.perDay < 1 ? "sell" : "sells"} a day.`, gain: `About ${gold(c.profit)} each`, copper: c.profit, estimate: true, href: `/auction/item/${c.itemId}`, link: "See prices", score: c.profit / 2 });
  for (const d of (i.market?.flips ?? []).slice(0, 2))
    out.push({ ...town, key: `flip|${d.item.id}`, title: `Buy ${d.qty.toLocaleString("en-US")} ${d.item.name} and resell`, why: `Ties up ${gold(d.cost)} until they sell, and prices can drop.`, gain: `About ${gold(d.profit)} if they all sell`, copper: d.profit, estimate: true, href: `/auction/item/${d.item.id}`, link: "See prices", score: 0 });
  return out;
}

/* ---------- Gear that isn't a drop ---------- */

function shopping(i: TonightInput, rates: Rate[]): Scored[] {
  const { me } = i;
  const out: Scored[] = [];
  type Way = { g: Goal; cost: number; where: string; key: string };
  const ways: Way[] = me.goals.flatMap((g) => {
    const w: Way[] = [];
    if (g.vendor?.copper && !g.vendor.tokens) w.push({ g, cost: g.vendor.copper, where: `Sold by ${g.vendor.name} in ${g.vendor.zone}`, key: `vendor ${g.vendor.name}` });
    if (g.buy) w.push({ g, cost: g.buy, where: "On the auction house", key: "ah" });
    if (g.craft?.cost != null && g.craft.crafters.length) {
      const by = g.craft.crafters[0];
      w.push({ g, cost: g.craft.cost, where: by.character === me.name ? "You can craft it" : `${by.owner ?? by.character} can craft it`, key: `craft ${g.itemId}` });
    }
    return w.sort((a, b) => a.cost - b.cost).slice(0, 1);
  });
  ways.sort((a, b) => a.cost - b.cost);
  // As many as the gold on this character covers, cheapest first
  let left = me.gold;
  const now = new Map<string, Way[]>();
  for (const w of ways) {
    if (w.cost > left) break;
    left -= w.cost;
    now.set(w.key, [...(now.get(w.key) ?? []), w]);
  }
  for (const [key, l] of now) {
    const cost = l.reduce((n, w) => n + w.cost, 0);
    out.push({ ...town, key: `get|${key}`, title: `Get ${list(l.map((w) => w.g.name))}`, why: `${l[0].where}. Costs ${gold(cost)} of your ${gold(me.gold)}.`, gain: `${l.length} ${l.length === 1 ? "upgrade" : "upgrades"} you can afford now`, copper: null, estimate: false, href: `/character/${me.id}#goals`, link: "Pre-BiS list", score: 10 + l.length });
  }
  const next = ways.find((w) => w.cost > me.gold);
  if (next) {
    const short = next.cost - me.gold;
    const rate = rates[0];
    const secs = rate ? Math.round((short / rate.rate) * 3600) : null;
    out.push({
      key: `save|${next.g.itemId}`, title: `Save for ${next.g.name}`, why: `${next.where} for ${gold(next.cost)}.${rate ? ` The time is from ${rate.place}, at about ${gold(rate.rate)} an hour.` : " Save a farming trip in game and this can say how long that takes."}`,
      secs, quick: false, long: secs !== null && secs > i.minutes * 60, gain: `${gold(short)} to go`, copper: null, estimate: secs !== null, href: "/goals", link: "Gold Goals", score: 0.05,
    });
  }
  return out;
}

/* ---------- Raids for parses ---------- */

const same = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase());

function parses(i: TonightInput): Scored[] {
  const out: Scored[] = [];
  const raid = (place: string, why: string, gain: string, score: number): Scored => {
    const s = i.data.places.find((p) => same(p.place, place));
    const secs = s?.median ?? null;
    return { key: `run|${s?.place ?? place}`, title: s?.place ?? place, why: `${why} ${secs ? `Usually this long, from ${s!.timed} logged ${s!.timed === 1 ? "run" : "runs"}.` : "No full run logged yet, so no idea how long it takes."}`, secs, quick: false, long: !!secs && secs > i.minutes * 60, gain, copper: null, estimate: false, href: "/raids", link: "Raid Prep", score };
  };
  if (i.parse?.state === "ok") {
    // One idea a raid: the boss with the most room in it
    const seen = new Set<string>();
    for (const w of i.parse.weakest) {
      if (seen.has(w.raid)) continue;
      seen.add(w.raid);
      out.push(raid(w.raid, `Your lowest best parse there is ${w.boss}.`, `Beat ${Math.floor(w.percent)} on ${w.boss}`, 100 - w.percent));
    }
  } else if (i.parse?.state === "none") {
    for (const place of i.raids?.places ?? []) out.push(raid(place, "You have no ranked raid kills yet.", "Your first parses", 50 - (i.data.places.find((p) => same(p.place, place))?.median ?? 40000) / 1000));
  }
  out.push({ ...town, key: "ready", title: "Get raid ready", why: "Missing enchants and the consumables top raiders of your role use, with today's prices.", gain: "Better parses in any raid", copper: null, estimate: false, href: `/character/${i.me.id}/ready`, link: "Raid checklist", score: 40 });
  return out;
}

// A raid people have already planned beats anything this could think of
function planned(i: TonightInput): Scored[] {
  return (i.raids?.plans ?? [])
    .filter((p) => p.at > i.now - 1800 && p.at < i.now + 14 * 3600)
    .map((p) => {
      const coming = p.answers.filter((a) => a.coming === "yes").map((a) => a.owner);
      const secs = i.data.places.find((x) => x.place === p.place)?.median ?? null;
      return { key: `run|${p.place}`, title: p.place, why: `Already planned. ${coming.length ? `${list(coming)} said they're coming.` : "Nobody has said they're coming yet."}`, secs, quick: false, long: false, gain: "Raid night", copper: null, estimate: false, href: "/raids", link: "Raid Prep", score: 1000 };
    });
}

/* ---------- Attunement hand-ins ---------- */

const handIn = ({ me }: TonightInput): Scored[] =>
  me.handIn
    ? [{ key: "attune|hand in", title: `Hand in ${me.handIn.name}`, why: me.handIn.back, secs: null, quick: false, long: false, gain: me.handIn.last ? "Finishes your Onyxia attunement" : "The next step of your Onyxia attunement", copper: null, estimate: false, href: `/character/${me.id}`, link: "See the steps", score: 1 }]
    : [];

/* ---------- Skills ---------- */

const GATHER = ["Mining", "Herbalism", "Skinning", "Fishing"];
const skills = (i: TonightInput): Scored[] =>
  i.me.skills
    .filter((s) => s.skill >= 100)
    .sort((a, b) => b.skill - a.skill)
    .slice(0, 2)
    .map((s) => ({ key: `skill|${s.name}`, title: `${s.name} to 300`, why: `You're at ${s.skill}.`, secs: null, quick: false, long: false, gain: `${300 - s.skill} points to go`, copper: null, estimate: false, ...(GATHER.includes(s.name) ? { href: null, link: "" } : { href: `/plans?who=${i.me.id}&prof=${encodeURIComponent(s.name)}`, link: "Cheapest way" }), score: s.skill / 300 }));

const SHOW = 5;
export function tonight(i: TonightInput, want: Want): Idea[] {
  const r = runs(i);
  const rates = farmRates(i.farm);
  const plan = planned(i);
  const lists: Record<Exclude<Want, "any">, Scored[]> = {
    gear: best([...shopping(i, rates), ...r.gear]),
    gold: best(money(i, rates)),
    parses: best([...plan, ...parses(i)]),
    friends: best([...plan, ...r.friends]),
  };
  const out: Scored[] = [];
  const add = (x: Scored | undefined) => {
    if (x && out.length < SHOW && !out.some((y) => y.key === x.key)) out.push(x);
  };
  if (want !== "any") {
    // Too long for tonight only fills in when little else is left
    const l = lists[want];
    for (const x of l) if (!x.long || out.length < 3) add(x);
    return out;
  }
  // Some of each, best first; the run that helps most people leads
  const fits = (l: Scored[]) => l.filter((x) => !x.long);
  plan.forEach(add);
  handIn(i).forEach(add);
  const turns = [fits(lists.friends), fits(lists.gear), fits(lists.gold).filter((x) => !x.key.startsWith("flip|")), fits(skills(i))];
  for (let n = 0; n < SHOW; n++) for (const l of turns) add(l.filter((x) => !out.some((y) => y.key === x.key))[0]);
  return out;
}
