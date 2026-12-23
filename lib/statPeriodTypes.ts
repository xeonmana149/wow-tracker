// Shared with the browser, so nothing is imported here

export const PERIODS = [
  { key: "session", label: "Last session", days: 0 },
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export type StatGain = { id: number; name: string; category: string; money: boolean; gain: number; before: number | null; best: boolean; to: number; who: string | null };
export type StatPeriod = { hidden: boolean; owner: boolean; since: number | null; from: number | null; until: number | null; who: string | null; compared: boolean; rows: StatGain[] };
