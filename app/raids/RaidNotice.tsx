"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { callRaids, when } from "./api";

// A line on the dashboard for a raid you haven't answered, or that's moved since
export default function RaidNotice() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    callRaids("GET", undefined, true).then((a) => {
      if (!alive || !a.ok) return;
      const next = a.data.plans.find((p) => p.at * 1000 > Date.now() && p.answers.find((x) => x.user === a.data.me)?.at !== p.at);
      if (next) setText(`${next.place} is planned for ${when(next.at)}. ${next.answers.some((x) => x.user === a.data.me) ? "The time has changed, so answer again" : "Say if you're coming"}`);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!text) return null;
  return (
    <Link href="/raids" className="mt-4 block rounded-lg border border-amber-700/60 bg-neutral-900/85 p-3 font-semibold text-amber-200 hover:underline">
      {text}
    </Link>
  );
}
