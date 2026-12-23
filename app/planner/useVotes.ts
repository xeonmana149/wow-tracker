"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { VoteAs, VoteView } from "../../lib/runVotes";

type Answer = { ok: true; data: VoteView } | { ok: false; signedOut: boolean; error: string };

export async function callVotes(set?: { place: string; as: VoteAs | null }): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch("/api/votes", {
      method: set ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(set ? { "Content-Type": "application/json" } : {}) },
      ...(set ? { body: JSON.stringify(set) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

export type Votes = {
  view: VoteView | null;
  signedOut: boolean;
  error: string;
  busy: boolean;
  mine: (place: string) => VoteAs | null;
  set: (place: string, as: VoteAs | null) => void;
};

// Tonight's votes, read again when you come back to the tab
export function useVotes(): Votes {
  const [view, setView] = useState<VoteView | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const take = useCallback((a: Answer) => {
    if (a.ok) setView(a.data);
    setSignedOut(!a.ok && a.signedOut);
    setError(a.ok || a.signedOut ? "" : a.error);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === "visible") callVotes().then((a) => alive && take(a));
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [take]);

  return {
    view,
    signedOut,
    error,
    busy,
    mine: (place) => view?.votes.find((v) => v.user === view.me && v.place === place)?.as ?? null,
    set: (place, as) => {
      setBusy(true);
      callVotes({ place, as }).then((a) => {
        take(a);
        setBusy(false);
      });
    },
  };
}
