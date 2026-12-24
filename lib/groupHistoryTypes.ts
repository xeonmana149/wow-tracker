import type { AwardResult } from "./awards";
import type { Player } from "./competitionTypes";

export const HISTORY_KINDS = { first: "First clears", raid: "Raid bosses", level: "Level 60", drop: "Epics", skill: "Professions and reputation", legacy: "Legacy", milestone: "Milestones", joined: "New characters" } as const;
export type HistoryKind = keyof typeof HISTORY_KINDS;
// big: worth a place in the highlights
export type HistoryEvent = { t: number; kind: HistoryKind; text: string; href: string | null; who: string[]; big: boolean };
export type FameEntry = { title: string; who: string[]; text: string; at: number | null; href: string | null };
export type SharedMilestone = { key: string; label: string; n: number; last: number; next: number };
export type GroupHistory = { players: Player[]; events: HistoryEvent[]; fame: FameEntry[]; milestones: SharedMilestone[]; awards: AwardResult[]; since: number | null };
