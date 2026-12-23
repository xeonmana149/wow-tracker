"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { loadAccountViewData, type AccountViewData } from "../../../../lib/accountView";
import { loadAccountPrivacy, type AccountPrivacy } from "../../../../lib/accountPrivacy";
import { AccountView } from "../../../AccountView";
import { PrivateNotice } from "../PrivateAccount";

// Account preview (2026-12-24, from the site review): what other people see,
// under the saved privacy settings. The page underneath is the same component
// and loader the public page uses, with the same characters left out.
// Owner only, because the list at the top names hidden characters.

type Preview = { privacy: AccountPrivacy; data: AccountViewData; hidden: string[] };

function Row({ what, who, children }: { what: string; who: "Everyone" | "Only you" | "Partly hidden"; children: ReactNode }) {
  const tone = who === "Only you" ? "text-green-400" : who === "Everyone" ? "text-amber-300" : "text-sky-300";
  return (
    <li className="grid gap-x-3 gap-y-0.5 border-t border-neutral-700 py-2 text-sm first:border-t-0 sm:grid-cols-[11rem_7rem_1fr]">
      <span className="font-semibold text-white">{what}</span>
      <span className={tone}>{who}</span>
      <span className="text-gray-400">{children}</span>
    </li>
  );
}

export default function AccountPreviewPage() {
  const { userId } = useParams<{ userId: string }>();
  const [state, setState] = useState<"loading" | "not-owner" | "failed" | Preview>("loading");

  useEffect(() => {
    let gone = false;
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user?.id !== userId) {
        if (!gone) setState("not-owner");
        return;
      }
      try {
        const [privacy, data, hidden] = await Promise.all([
          loadAccountPrivacy(supabase, userId),
          loadAccountViewData(supabase, userId, auth.user.created_at ?? null, false),
          supabase.from("characters").select("name").eq("user_id", userId).eq("hidden", true).order("name"),
        ]);
        if (hidden.error) throw hidden.error;
        if (!gone) setState({ privacy, data, hidden: hidden.data.map((c: { name: string }) => c.name) });
      } catch {
        if (!gone) setState("failed");
      }
    })();
    return () => { gone = true; };
  }, [userId]);

  if (typeof state === "string") {
    return (
      <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
        <h1 className="text-2xl font-bold">What other people see</h1>
        <p className="mt-4 text-sm text-gray-400">
          {state === "loading" ? "Loading..." : state === "failed" ? "Couldn't load the preview. Refresh to try again." : (
            <>You can only preview your own account. <Link href="/login" className="text-amber-400 hover:underline">Log in</Link></>
          )}
        </p>
      </main>
    );
  }

  const { privacy, data, hidden } = state;
  return (
    <>
      <section className="mx-auto max-w-6xl p-4 pb-0 text-white md:p-6 md:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">What other people see</h1>
          <div className="flex flex-wrap gap-4 text-sm">
            <Link href={`/account/${userId}/settings`} className="text-amber-400 hover:underline">Change settings</Link>
            <Link href="/account" className="text-amber-400 hover:underline">← Back to your account</Link>
          </div>
        </div>
        <ul className="mt-4 rounded-md border border-neutral-700 bg-neutral-800 px-4 py-2">
          <Row what="Account page" who={privacy.isPrivate ? "Only you" : "Everyone"}>
            {privacy.isPrivate
              ? "Your overview, achievements, statistics and activity pages are closed. Your characters still show on Friends and Leaderboards unless you hide them."
              : "Overview, achievements, statistics and activity."}
          </Row>
          <Row what="Characters" who={hidden.length ? "Partly hidden" : "Everyone"}>
            {hidden.length
              ? `Hidden: ${hidden.join(", ")}. They're left out of your account page, Friends, Leaderboards and the activity feed. Anyone with a direct link can still open them, and they can still appear in group runs and raid parses.`
              : `All ${data.characters.length}, with their gear, talents, professions and wishlist.`}
          </Row>
          <Row what="Total playtime" who={privacy.showPlaytime && !privacy.isPrivate ? "Everyone" : "Partly hidden"}>
            {privacy.showPlaytime && !privacy.isPrivate ? "On your account page, with the hours for each character." : "Not on your account page. Leaderboards still show each character's hours."}
          </Row>
          <Row what="Activity feed" who={privacy.showActivity ? "Everyone" : "Partly hidden"}>
            {privacy.showActivity
              ? "Your level-ups, drops, achievements and dungeon clears."
              : privacy.isPrivate ? "Not in the feed, and your own activity page is closed." : "Not in the feed. Your own activity page still lists it."}
          </Row>
          <Row what="Gold" who="Partly hidden">
            What each character is carrying shows on Friends and Leaderboards. Lifetime gold figures only show to you.
          </Row>
          <Row what="Auctions and plans" who="Only you">
            My auctions, Gold Goals, shopping lists and price alerts.
          </Row>
        </ul>
        <p className="mt-3 text-xs text-gray-500">This uses your saved settings. Below is your account page as anyone else gets it.</p>
      </section>
      <div className="mx-auto mt-2 max-w-6xl border-t border-dashed border-amber-500/40" />
      {privacy.isPrivate ? <PrivateNotice /> : <AccountView data={data} hidePlaytime={!privacy.showPlaytime} />}
    </>
  );
}
