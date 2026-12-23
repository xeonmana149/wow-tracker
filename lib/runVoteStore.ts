// Server-only. Everyone's votes for tonight: one small file per account in
// the market bucket (run-votes/<user id>.json), so two people voting at once
// can't overwrite each other. Voters are the accounts in the Group Planner.

import "server-only";
import { logPlaces } from "./collectionLog";
import { getJsonOrThrow, putJson } from "./marketStore";
import { MAX_LEVEL } from "./progress";
import { cleanBallot, withPick, type Ballot, type VoteAs, type VoteView, type Voter } from "./runVotes";
import { supabase } from "./supabase";
import { nightOf } from "./weeks";

const file = (user: string) => `run-votes/${user}.json`;
const tonight = () => nightOf(Date.now() / 1000);

async function read(user: string): Promise<Ballot | null> {
  const raw = await getJsonOrThrow(file(user));
  return raw === null ? null : cleanBallot(raw);
}

async function voters(): Promise<Voter[]> {
  const { data, error } = await supabase.from("characters").select("user_id, profiles!user_id(display_name)").eq("hidden", false).eq("level", MAX_LEVEL).order("name");
  if (error) throw new Error(error.message);
  const out = new Map<string, Voter>();
  for (const c of (data ?? []) as unknown as { user_id: string | null; profiles: { display_name?: string } | null }[])
    if (c.user_id && !out.has(c.user_id)) out.set(c.user_id, { id: c.user_id, name: c.profiles?.display_name ?? "Unknown" });
  return [...out.values()];
}

export async function voteView(user: string): Promise<VoteView> {
  const night = tonight();
  const list = await voters();
  const canVote = list.some((v) => v.id === user);
  // Only the group sees the group's votes
  if (!canVote) return { me: user, canVote, night, voters: [], votes: [] };
  const ballots = await Promise.all(list.map((v) => read(v.id)));
  return {
    me: user,
    canVote,
    night,
    voters: list,
    votes: ballots.flatMap((b, i) => (b?.night === night ? b.picks.map((p) => ({ ...p, user: list[i].id })) : [])),
  };
}

export async function vote(user: string, place: string, as: VoteAs | null): Promise<"ok" | "not-allowed" | "no-place" | "too-many"> {
  if (!logPlaces().some((p) => p.name === place)) return "no-place";
  if (!(await voters()).some((v) => v.id === user)) return "not-allowed";
  const next = withPick(await read(user), tonight(), place, as);
  if (!next) return "too-many";
  await putJson(file(user), next);
  return "ok";
}
