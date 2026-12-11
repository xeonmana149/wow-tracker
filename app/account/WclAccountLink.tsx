"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

// Connect Warcraft Logs (2026-12-11, "thats not really linking if I have to
// paste a warcraft log report every time"): one sign-in on Warcraft Logs,
// and every raid you upload there (private ones too) gives real parses on
// our runs. Sign-in: app/api/wcl/connect + callback, lib/wclUser.ts. A
// pasted report link still works as a fallback (app/api/wcl/account).
export default function WclAccountLink({ userId }: { userId: string }) {
  const [linked, setLinked] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [paste, setPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase
      .from("profiles")
      .select("wcl_user_name")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => setLinked((data as { wcl_user_name?: string | null } | null)?.wcl_user_name ?? null));
    // Back from signing in on Warcraft Logs
    const q = new URLSearchParams(window.location.search);
    const wcl = q.get("wcl");
    if (wcl) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMessage(wcl === "linked" ? `Connected ${q.get("name") ?? "your account"}.` : (q.get("reason") ?? "Couldn't connect Warcraft Logs."));
      if (wcl === "linked" && q.get("name")) setLinked(q.get("name"));
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [userId]);

  async function call(method: "POST" | "DELETE", path: string, body?: unknown) {
    const { data } = await supabase.auth.getSession();
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { ok: res.ok, j: (await res.json().catch(() => ({}))) as { error?: string; url?: string; account?: { name: string } | null } };
  }

  async function connect() {
    setBusy(true);
    setMessage("");
    const { ok, j } = await call("POST", "/api/wcl/connect");
    if (ok && j.url) window.location.href = j.url;
    else {
      setMessage(j.error ?? "Couldn't start the Warcraft Logs sign-in.");
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    const { ok, j } = await call("DELETE", "/api/wcl/connect");
    if (ok) {
      setLinked(null);
      setMessage("Disconnected.");
    } else setMessage(j.error ?? "Couldn't disconnect.");
    setBusy(false);
  }

  async function savePasted() {
    setBusy(true);
    setMessage("");
    const { ok, j } = await call("POST", "/api/wcl/account", { url });
    if (ok) {
      setLinked(j.account?.name ?? null);
      setUrl("");
      setPaste(false);
      setMessage(j.account ? `Linked ${j.account.name}.` : "Unlinked.");
    } else setMessage(j.error ?? "Couldn't save it.");
    setBusy(false);
  }

  return (
    <div className="mt-4 rounded border border-neutral-700 p-3">
      <h3 className="text-sm font-semibold">Warcraft Logs</h3>
      <p className="mt-1 text-xs text-gray-400">
        {linked ? (
          <>
            Connected as <b className="text-gray-200">{linked}</b>. Raids you upload to Warcraft Logs get real parses on our runs.
          </>
        ) : (
          "Connect your Warcraft Logs account once, and every raid you upload there gets real parses on our runs - nothing to paste."
        )}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" disabled={busy} onClick={connect} className="rounded bg-blue-600 px-3 py-1 font-semibold text-white disabled:opacity-50">
          {linked ? "Reconnect Warcraft Logs" : "Connect Warcraft Logs"}
        </button>
        {linked ? (
          <button type="button" disabled={busy} onClick={disconnect} className="text-xs text-gray-400 hover:underline">
            Disconnect
          </button>
        ) : (
          <button type="button" onClick={() => setPaste(!paste)} className="text-xs text-gray-400 hover:underline">
            or paste a report link instead
          </button>
        )}
      </div>
      {paste ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="A report you uploaded: https://forever.warcraftlogs.com/reports/..."
            aria-label="Warcraft Logs report link"
            className="min-w-[16rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
          />
          <button type="button" disabled={busy || !url.trim()} onClick={savePasted} className="rounded bg-neutral-700 px-3 py-1 text-white disabled:opacity-50">
            Link
          </button>
        </div>
      ) : null}
      {message ? <p className="mt-1 text-xs text-gray-300">{message}</p> : null}
    </div>
  );
}
