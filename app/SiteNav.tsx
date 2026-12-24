"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import LeaderChip from "./LeaderChip";
import SearchBox from "./SearchBox";
import { PlayerName } from "./Look";
import LatestDropChip from "./LatestDropChip";

// Top bar (2026-09-28 layout rework) - used to also hold the row of nav
// buttons (Dashboard/Items/Friends/Leaderboards/Legacy/News); those moved
// to SiteSidebar.tsx (see app/navLinks.tsx for the shared list), so this is
// now just the slim strip across the top: a search box and the logged-in-
// as/login area, matching the reference screenshot's top bar.
//
// The search box is SearchBox.tsx.
export default function SiteNav() {
  const [name, setName] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    async function loadName(userId: string | undefined) {
      if (!userId) {
        setName(null);
        setReady(true);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", userId)
        .single();
      setName(data?.display_name ?? "Unknown");
      setId(userId);
      setReady(true);
    }

    supabase.auth.getUser().then(({ data }) => loadName(data.user?.id));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => loadName(session?.user?.id), 0);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    await supabase.auth.signOut();
  }

  return (
    <nav className="nav-bar" style={{ marginBottom: 0 }}>
      {/* Room for the Activity button on phones (ActivitySidebar.tsx) */}
      <div className="w-10 shrink-0 md:hidden" aria-hidden="true" />

      <SearchBox />

      <div className="ml-auto flex min-h-9 items-center gap-3">
        <LatestDropChip />
        <LeaderChip />
        {ready &&
          (name ? (
            <>
              <span className="text-sm text-gray-400">
                Logged in as <Link href="/account" className="font-bold text-white hover:underline"><PlayerName id={id} name={name} /></Link>
              </span>
              <button onClick={handleLogout} className="nav-btn">
                Log out
              </button>
            </>
          ) : (
            <Link href="/login" className="nav-btn nav-btn-active">
              Log in / Sign up
            </Link>
          ))}
      </div>
    </nav>
  );
}