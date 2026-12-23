"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { standings } from "../../lib/runVotes";
import { callVotes } from "./useVotes";

// A line on the dashboard when friends have voted for tonight and you haven't
export default function VoteNotice() {
  const [place, setPlace] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    callVotes().then((a) => {
      if (alive && a.ok && a.data.canVote && !a.data.votes.some((v) => v.user === a.data.me)) setPlace(standings(a.data)[0]?.place ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!place) return null;
  return (
    <Link href="/planner" className="mt-4 block rounded-lg border border-amber-700/60 bg-neutral-900/85 p-3 font-semibold text-amber-200 hover:underline">
      Your friends are voting on tonight&apos;s run. {place} is up. Add your vote
    </Link>
  );
}
