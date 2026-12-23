"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SavedLists } from "../../../lib/shoppingLists";
import { supabase } from "../../../lib/supabase";
import { lookAtAccount, saveToAccount, stopSaving, type ShopState } from "../shoppingStore";

const link = "text-amber-300 hover:underline disabled:opacity-50";

// Lists stay in this browser unless you ask for them on your account
export default function AccountSaving({ state }: { state: ShopState }) {
  const [found, setFound] = useState<{ user: string; saved: SavedLists } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<string | null | undefined>(undefined); // undefined: not known yet
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => alive && setMe(data.session?.user.id ?? null));
    return () => {
      alive = false;
    };
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const a = await lookAtAccount();
    if ("error" in a) setError(a.error);
    // Nothing to choose between when only one side has lists
    else if (a.saved.lists.length && state.lists.some((l) => l.items.length)) setFound(a);
    else await saveToAccount(a.user, a.saved, "both");
    setBusy(false);
  }
  async function choose(use: "both" | "account") {
    if (!found) return;
    setBusy(true);
    await saveToAccount(found.user, found.saved, use);
    setFound(null);
    setBusy(false);
  }

  if (me === undefined) return null;
  return (
    <div className="text-sm text-gray-400">
      {state.account ? (
        <p>
          {me !== state.account ? (
            <>These lists are saved to {me ? "a different account" : "your account"}, so changes stay in this browser until you <Link href="/login" className={link}>log in{me ? " to it" : ""}</Link>.</>
          ) : state.dirty ? "Saving to your account..." : "Saved to your account, so they show wherever you log in. Only you can see them."}{" "}
          <button type="button" onClick={stopSaving} className={link}>Keep them in this browser only</button>
        </p>
      ) : found ? (
        <div className="rounded border border-amber-700/60 bg-neutral-900/85 p-3">
          <p className="text-gray-200">
            Your account already has {found.saved.lists.length === 1 ? "a list" : `${found.saved.lists.length} lists`}: {found.saved.lists.map((l) => l.name).join(", ")}. Lists with the same name won&apos;t be added together; yours gets a number after its name.
          </p>
          <p className="mt-2 flex flex-wrap gap-4">
            <button type="button" disabled={busy} onClick={() => choose("both")} className={link}>Keep both</button>
            <button type="button" disabled={busy} onClick={() => choose("account")} className={link}>Use my account&apos;s and drop the ones here</button>
            <button type="button" disabled={busy} onClick={() => setFound(null)} className="hover:text-gray-200">Cancel</button>
          </p>
        </div>
      ) : me ? (
        <p>Your lists are kept in this browser. <button type="button" disabled={busy} onClick={start} className={link}>Save them to my account</button> to see them on your other devices.</p>
      ) : (
        <p>Your lists are kept in this browser. <Link href="/login" className={link}>Log in</Link> to save them to your account.</p>
      )}
      {error && <p role="alert" className="mt-1 text-red-300">{error}</p>}
    </div>
  );
}
