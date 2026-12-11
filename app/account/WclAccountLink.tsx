"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

// Link your Warcraft Logs account (2026-12-11): reports it uploads are
// checked for our raid kills, so their real parses show on our runs.
// Saved by app/api/wcl/account.
export default function WclAccountLink({ userId }: { userId: string }) {
  const [linked, setLinked] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase
      .from("profiles")
      .select("wcl_user_name")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => setLinked((data as { wcl_user_name?: string | null } | null)?.wcl_user_name ?? null));
  }, [userId]);

  async function save(value: string) {
    setBusy(true);
    setMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/wcl/account", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ url: value }),
      });
      const j = (await res.json()) as { error?: string; account?: { name: string } | null };
      if (!res.ok) setMessage(j.error ?? "Couldn't save it.");
      else {
        setLinked(j.account?.name ?? null);
        setUrl("");
        setMessage(j.account ? `Linked ${j.account.name}.` : "Unlinked.");
      }
    } catch {
      setMessage("Couldn't save it.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 rounded border border-neutral-700 p-3">
      <h3 className="text-sm font-semibold">Warcraft Logs account</h3>
      <p className="mt-1 text-xs text-gray-400">
        {linked ? (
          <>
            Linked: <b className="text-gray-200">{linked}</b>. Raids you upload there get real parses on our runs.
          </>
        ) : (
          "Paste a link to any report you uploaded to Warcraft Logs Forever. Raids you upload then get real parses on our runs."
        )}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://forever.warcraftlogs.com/reports/..."
          aria-label="Warcraft Logs report link"
          className="min-w-[16rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
        />
        <button type="button" disabled={busy || !url.trim()} onClick={() => save(url)} className="rounded bg-blue-600 px-3 py-1 text-white disabled:opacity-50">
          {linked ? "Change" : "Link"}
        </button>
        {linked ? (
          <button type="button" disabled={busy} onClick={() => save("")} className="text-xs text-gray-400 hover:underline">
            Unlink
          </button>
        ) : null}
      </div>
      {message ? <p className="mt-1 text-xs text-gray-300">{message}</p> : null}
    </div>
  );
}
