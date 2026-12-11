"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../../../lib/supabase";

// Paste the raid's Warcraft Logs report (2026-12-11): the run then shows
// that report's real parses. Shown to people with a character in the run;
// saved by app/api/wcl/report.
export default function WclReportBox({ runId, code, memberIds }: { runId: string; code: string | null; memberIds: string[] }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [member, setMember] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setToken(data.session?.access_token ?? null);
      setMember(!!data.session && memberIds.includes(data.session.user.id));
    });
  }, [memberIds]);

  if (!token || !member) return null;

  async function save(value: string) {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/wcl/report", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ runId, url: value }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) setMessage(j.error ?? "Couldn't save it.");
      else {
        setUrl("");
        setMessage(value ? "Saved. Parses show once Warcraft Logs has ranked the kills." : "Removed.");
        router.refresh();
      }
    } catch {
      setMessage("Couldn't save it.");
    }
    setBusy(false);
  }

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) void save(url);
      }}
    >
      {code ? (
        <span className="text-gray-400">
          Report:{" "}
          <a href={`https://forever.warcraftlogs.com/reports/${code}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
            {code}
          </a>
        </span>
      ) : (
        <span className="text-gray-400">On Warcraft Logs?</span>
      )}
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste the Warcraft Logs report link"
        aria-label="Warcraft Logs report link"
        className="min-w-[16rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
      />
      <button type="submit" disabled={busy || !url.trim()} className="rounded bg-blue-600 px-2 py-1 text-white disabled:opacity-50">
        {code ? "Change" : "Add report"}
      </button>
      {code ? (
        <button type="button" disabled={busy} onClick={() => save("")} className="text-gray-400 hover:underline">
          Remove
        </button>
      ) : null}
      {message ? <span className="basis-full text-gray-300">{message}</span> : null}
    </form>
  );
}
