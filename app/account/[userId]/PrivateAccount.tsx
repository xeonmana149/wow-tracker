"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { loadAccountViewData, type AccountViewData } from "../../../lib/accountView";
import { loadAccountStatisticsData, type AccountStatisticsData } from "../../../lib/accountStatistics";
import { AchievementsBody, StatisticsBody } from "./AccountBodies";
import ActivityFeed from "./activity/ActivityFeed";

// What a private account's pages show. The server can't tell who is looking,
// so it sends this with no account data in it; when the browser turns out to
// be signed in as the owner, it loads their own page here instead.

type Page = "overview" | "achievements" | "statistics" | "activity";
type Mine =
  | { page: "achievements"; name: string; data: AccountViewData }
  | { page: "statistics"; name: string; data: AccountStatisticsData }
  | { page: "activity"; name: string };

export function PrivateNotice({ owner = false }: { owner?: boolean }) {
  return (
    <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
      <h1 className="text-3xl font-bold">This account is private</h1>
      <p className="mt-4 text-sm text-gray-400">
        {owner ? (
          <>This is what other people see here. <Link href="/account" className="text-amber-400 hover:underline">Open your own account page</Link></>
        ) : (
          <>Only its owner can see this page. <Link href="/" className="text-amber-400 hover:underline">Back to Dashboard</Link></>
        )}
      </p>
    </main>
  );
}

export default function PrivateAccount({ userId, page }: { userId: string; page: Page }) {
  const [owner, setOwner] = useState(false);
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (gone || auth.user?.id !== userId) return;
      setOwner(true);
      if (page === "overview") return;
      try {
        const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();
        const name = profile?.display_name ?? "Account";
        const loaded: Mine =
          page === "achievements" ? { page, name, data: await loadAccountViewData(supabase, userId, null, false) }
          : page === "statistics" ? { page, name, data: await loadAccountStatisticsData(supabase, userId) }
          : { page: "activity", name };
        if (!gone) setMine(loaded);
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [userId, page]);

  if (mine?.page === "achievements") return <AchievementsBody userId={userId} name={mine.name} data={mine.data} />;
  if (mine?.page === "statistics") return <StatisticsBody userId={userId} name={mine.name} data={mine.data} />;
  if (mine?.page === "activity") {
    return (
      <main className="mx-auto max-w-4xl p-4 text-white md:p-6">
        <h1 className="text-2xl font-bold">Activity</h1>
        <ActivityFeed accountUserId={userId} accountName={mine.name} />
      </main>
    );
  }
  if (owner && page !== "overview") {
    return <main className="mx-auto max-w-6xl p-4 text-white md:p-6">{failed ? "Couldn't load your page. Refresh to try again." : "Loading..."}</main>;
  }
  return <PrivateNotice owner={owner} />;
}
