"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import Home from "./dashboard/Home";

// The front page: your dashboard, or the way in
export default function Dashboard() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user?.id ?? null));
  }, []);
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      {user === undefined ? (
        "Loading..."
      ) : user ? (
        <Home key={user} userId={user} />
      ) : (
        <>
          <h1 className="text-4xl font-bold">WoW Forever Tracker</h1>
          <p className="mt-4">Track your characters, gear and talents with your friends.</p>
          <Link href="/login" className="mt-6 inline-block rounded bg-blue-600 px-4 py-2 text-white">Log in / Sign up</Link>
        </>
      )}
    </main>
  );
}
