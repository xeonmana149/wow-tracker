// Picks what to run from what everyone still needs (lib/goals.ts gives the
// data). Plain functions, shared by the planner and the dashboard.
import type { Goal, Person, PlaceStats, PlannerData } from "../../lib/goalTypes";
import type { Role } from "../../lib/runRole";

export type Minutes = 30 | 60 | 90; // 90 = "90 or more"
export type Kind = "dungeons" | "raids";

export type Option = {
  place: string;
  guide: string;
  raid: boolean;
  stats: PlaceStats | null;
  helps: { person: Person; goals: Goal[] }[];
  contested: string[]; // items more than one of them needs
  fit: "fits" | "long" | "unknown";
};

export function options(data: PlannerData, here: Person[], minutes: Minutes, kind: Kind): Option[] {
  const by = new Map<string, Option>();
  for (const person of here) {
    for (const g of person.goals) {
      if (!g.at || g.at.raid !== (kind === "raids")) continue;
      let o = by.get(g.at.place);
      if (!o) {
        const stats = data.places.find((p) => p.place === g.at!.place) ?? null;
        const fit = !stats?.median ? "unknown" : minutes === 90 || stats.median <= minutes * 60 ? "fits" : "long";
        o = { place: g.at.place, guide: g.at.guide, raid: g.at.raid, stats, helps: [], contested: [], fit };
        by.set(g.at.place, o);
      }
      const mine = o.helps.find((h) => h.person.id === person.id);
      if (mine) mine.goals.push(g);
      else o.helps.push({ person, goals: [g] });
    }
  }
  const out = [...by.values()];
  for (const o of out) {
    const names = o.helps.flatMap((h) => h.goals.map((g) => g.name));
    o.contested = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  }
  // Whoever chose their own list counts before a suggested set, then most
  // people helped, most items, and the shorter run
  const fitRank = { fits: 0, unknown: 1, long: 2 };
  const chosen = (o: Option) => o.helps.filter((h) => h.person.from === "list").length;
  const items = (o: Option) => o.helps.reduce((n, h) => n + h.goals.length, 0);
  return out.sort(
    (a, b) =>
      fitRank[a.fit] - fitRank[b.fit] ||
      b.helps.length - a.helps.length ||
      chosen(b) - chosen(a) ||
      items(b) - items(a) ||
      (a.stats?.median ?? 1e9) - (b.stats?.median ?? 1e9)
  );
}

export const mins = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
};

export function timeNote(o: Option, minutes: Minutes): string {
  if (!o.stats?.median) return "No full run of this logged yet, so no idea how long it takes";
  const from = `${o.stats.timed} logged ${o.stats.timed === 1 ? "run" : "runs"}`;
  const base = `Usually ${mins(o.stats.median)}, from ${from}`;
  if (minutes === 90) return base;
  const left = minutes * 60 - o.stats.median;
  return left >= 0 ? `${base}; leaves ${mins(left)} to form and travel` : `${base}, longer than you have`;
}

// A 5-player group's empty places
export function stillNeed(roles: Role[]): string {
  const n = (r: Role) => roles.filter((x) => x === r).length;
  const out: string[] = [];
  if (!n("tank")) out.push("a tank");
  if (!n("healer")) out.push("a healer");
  const places = 5 - roles.length - out.length;
  if (places > 0) out.push(`${places} damage`);
  return out.join(", ");
}
