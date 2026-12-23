export type Entry = { player: string; value: number; text: string; detail: string | null; href: string | null; place: number; points: number };
export type Competition = { key: string; name: string; rule: string; entries: Entry[] };
export type Player = { id: string; name: string; main: { id: string; cls: string } | null };
export type Standing = { player: string; points: number; wins: number; place: number };
export type WeekResult = { week: string; start: number; end: number; over: boolean; competitions: Competition[]; standings: Standing[] };
