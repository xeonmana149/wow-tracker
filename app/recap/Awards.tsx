"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AWARD_KEYS, AWARDS, TO_WIN, type AwardKey, type AwardView } from "../../lib/awards";
import { supabase } from "../../lib/supabase";
import { voted } from "../social";

type Answer = { ok: true; data: AwardView } | { ok: false; signedOut: boolean; error: string };
async function call(body?: unknown): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "" };
  try {
    const res = await fetch("/api/awards", { method: body ? "PUT" : "GET", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

// Votes on the week that just finished
export default function Awards({ week }: { week: string }) {
  const [view, setView] = useState<AwardView | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const take = (a: Answer) => {
    if (a.ok) setView(a.data);
    setSignedOut(!a.ok && a.signedOut);
    setError(a.ok ? "" : a.error);
  };
  useEffect(() => {
    let alive = true;
    call().then((a) => alive && take(a));
    return () => { alive = false; };
  }, []);
  if (view && (!view.canVote || view.week !== week)) return null;

  const mine = view?.votes.find((v) => v.by === view.me)?.picks ?? {};
  const set = async (key: AwardKey, pick: string) => {
    setBusy(true);
    const a = await call({ week, key, pick: pick || null });
    take(a);
    if (a.ok) voted();
    setBusy(false);
  };
  const label = (key: AwardKey, id: string) => (key === "funny" ? (view?.moments.find((m) => m.id === id)?.text ?? "a death") : (view?.players.find((p) => p.id === id)?.name ?? "Unknown"));
  const field = "mt-1 w-full min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-gray-100";
  return (
    <section id="awards" className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <h2 className="text-lg font-bold">Vote for the week&apos;s awards</h2>
      <p className="mt-1 text-xs text-gray-400">Open until Sunday midnight, Adelaide time. It takes {TO_WIN} votes to win, and you can&apos;t vote for yourself.</p>
      {error && <p role="status" className="mt-2 text-sm text-red-300">{error}</p>}
      {signedOut ? <p className="mt-3 text-sm text-gray-300"><Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to vote.</p> : !view ? !error && <p className="mt-3 text-sm text-gray-400">Loading votes...</p> : (
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {AWARD_KEYS.map((key) => {
            const options = key === "funny" ? view.moments.filter((m) => m.user !== view.me).map((m) => ({ id: m.id, name: m.text })) : view.players.filter((p) => p.id !== view.me);
            const given = view.votes.filter((v) => v.picks[key]);
            return (
              <div key={key} className="min-w-0">
                <label className="text-sm font-bold">{AWARDS[key]}
                  <select value={mine[key] ?? ""} disabled={busy || options.length === 0} onChange={(e) => set(key, e.target.value)} className={field}>
                    <option value="">{options.length ? "Pick one" : "Nothing to pick from"}</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                <ul className="mt-2 text-xs text-gray-300">{given.map((v) => <li key={v.by}>{v.by === view.me ? "You" : v.name}: {label(key, v.picks[key]!)}</li>)}</ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
