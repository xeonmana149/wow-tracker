// Competition weeks: Monday to Sunday, midnight to midnight in Adelaide,
// where the players are. A week goes by its Monday ("2026-12-21").

const ZONE = "Australia/Adelaide";
const DAY = 86400;

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

// The Adelaide clock at a moment, as if it were UTC
function local(t: number): number {
  const p = Object.fromEntries(parts.formatToParts(new Date(t * 1000)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) / 1000;
}

// The evening a moment belongs to, by its date. After midnight still counts
// as the night before, until 6 am.
export const nightOf = (t: number) => new Date((local(t) - 6 * 3600) * 1000).toISOString().slice(0, 10);

export function weekOf(t: number): string {
  const day = Math.floor(local(t) / DAY);
  // Day 0 (1 Jan 1970) was a Thursday
  return new Date((day - ((day + 3) % 7)) * DAY * 1000).toISOString().slice(0, 10);
}

export const addWeeks = (week: string, n: number) => new Date(Date.parse(week) + n * 7 * DAY * 1000).toISOString().slice(0, 10);

// When a week starts, in unix seconds. Checked against the offset at that
// moment, so weeks around daylight saving still start at midnight.
export function weekStart(week: string): number {
  const want = Date.parse(week) / 1000;
  let t = want - (local(want) - want);
  t = want - (local(t) - t);
  return t;
}

export const isWeek = (s: string | undefined): s is string => !!s && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).getUTCDay() === 1;
