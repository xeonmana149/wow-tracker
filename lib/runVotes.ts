// Tonight's vote on what to run (2026-12-24, from the site review). Pure
// rules, shared by the server (lib/runVoteStore.ts) and the Group Planner.

export type VoteAs = "want" | "help"; // wants to go there, or is happy to help
export type Ballot = { night: string; picks: { place: string; as: VoteAs }[] };
export type Voter = { id: string; name: string };
export type Vote = { place: string; user: string; as: VoteAs };
export type VoteView = { me: string; canVote: boolean; night: string; voters: Voter[]; votes: Vote[] };
export type Standing = { place: string; want: string[]; help: string[]; leads: boolean };

export const MAX_PICKS = 5;

// What's saved, checked. Null when it makes no sense.
export function cleanBallot(raw: unknown): Ballot | null {
  const b = raw as Ballot | null;
  if (!b || typeof b !== "object" || typeof b.night !== "string" || !Array.isArray(b.picks)) return null;
  const picks = b.picks.filter((p) => p && typeof p.place === "string" && (p.as === "want" || p.as === "help"));
  return { night: b.night, picks: picks.slice(0, MAX_PICKS).map(({ place, as }) => ({ place, as })) };
}

// A ballot with one place's vote set, changed or (null) taken back. Last
// night's votes don't carry over. Null when there are too many.
export function withPick(had: Ballot | null, night: string, place: string, as: VoteAs | null): Ballot | null {
  const picks = had?.night === night ? had.picks : [];
  const at = picks.findIndex((p) => p.place === place);
  if (as === null) return { night, picks: picks.filter((p) => p.place !== place) };
  if (at >= 0) return { night, picks: picks.map((p, i) => (i === at ? { place, as } : p)) };
  return picks.length >= MAX_PICKS ? null : { night, picks: [...picks, { place, as }] };
}

// Most people who want it first, then most happy to help. Someone who only
// offers help backs a place, but help alone can't put it in the lead.
export function standings(v: Pick<VoteView, "voters" | "votes">): Standing[] {
  const name = new Map(v.voters.map((x) => [x.id, x.name]));
  const by = new Map<string, Standing>();
  for (const x of v.votes) {
    const who = name.get(x.user);
    if (!who) continue;
    const s = by.get(x.place) ?? { place: x.place, want: [], help: [], leads: false };
    s[x.as].push(who);
    by.set(x.place, s);
  }
  const out = [...by.values()].sort((a, b) => b.want.length - a.want.length || b.help.length - a.help.length || a.place.localeCompare(b.place));
  const top = out[0];
  for (const s of out) s.leads = top.want.length > 0 && s.want.length === top.want.length && s.help.length === top.help.length;
  return out;
}
