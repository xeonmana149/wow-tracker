"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { formatDuration } from "../../../lib/runs";
import { ItemTooltips } from "../../ActivityText";
import LocalTime from "../../LocalTime";
import KindTabs from "../KindTabs";
import Report, { TABS, type Tab } from "./Report";
import type { Detail, Kind, Parses, Summary } from "./model";
import "./review.css";

// The Performance page's run view: recent runs on the left, the open one on
// the right (./Report.tsx). Everything is in the address (run, player,
// character), so any view can be linked to.

const WHEN: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };

type Loaded = { key: string; data: Parses | null };

export default function RunReview({
  kind,
  runs,
  characters,
  character,
  detail,
  missing,
  failed,
  start: linked,
}: {
  kind: Kind;
  runs: Summary[];
  characters: { name: string; n: number }[];
  character: string | null;
  detail: Detail | null;
  missing: boolean;
  failed: boolean; // the stored runs couldn't be read
  start: { run: string; part: string | null; boss: number | null; pull: number | null } | null; // what a copied link opens
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false); // the list, on a phone
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === linked?.part) ?? TABS[0]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const search = useDeferredValue(query.trim().toLowerCase());
  const shown = search ? runs.filter((r) => `${r.place} ${r.ours.join(" ")}`.toLowerCase().includes(search)) : runs;

  const href = useCallback(
    (to: { run?: string; player?: string; character?: string | null }) => {
      const q = new URLSearchParams({ tab: kind });
      const who = to.character === undefined ? character : to.character;
      if (to.run) q.set("run", to.run);
      if (to.player) q.set("player", to.player);
      if (who) q.set("character", who);
      return `/runs?${q}`;
    },
    [kind, character]
  );
  const go = useCallback((url: string) => start(() => router.push(url, { scroll: false })), [router]);
  // Plain clicks keep the page in place while the next run loads; ctrl,
  // shift or middle click opens a tab as any link does
  const follow = (e: MouseEvent, url: string) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setOpen(false);
    go(url);
  };

  // Warcraft Logs, once the raid is on screen
  const wclKey = detail?.wcl ? `${detail.id}|${detail.focus.name}|${detail.wcl.report ?? ""}` : null;
  const runId = detail?.id;
  const focus = detail?.focus.name;
  useEffect(() => {
    if (!wclKey || !runId || !focus) return;
    const stop = new AbortController();
    fetch(`/api/runs/parses?${new URLSearchParams({ run: runId, player: focus })}`, { signal: stop.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Parses>) : null))
      .then((data) => setLoaded({ key: wclKey, data }))
      .catch(() => {
        if (!stop.signal.aborted) setLoaded({ key: wclKey, data: null });
      });
    return () => stop.abort();
  }, [wclKey, runId, focus]);
  const parses = loaded && loaded.key === wclKey ? loaded.data ?? "failed" : wclKey ? "loading" : null;

  return (
    <main className="wr">
      <header className="wr-top">
        <h1>Performance</h1>
        <Link href={`/runs?view=leaderboards&tab=${kind}`} className="wr-button">
          {kind === "raids" ? "Raid rankings & records" : "Leaderboards & records"} →
        </Link>
      </header>
      <KindTabs tab={kind} href={(t) => `/runs?tab=${t}${character ? `&character=${encodeURIComponent(character)}` : ""}`} />

      <div className="wr-layout">
        <aside className="wr-side">
          <button type="button" className="wr-toggle" aria-expanded={open} aria-controls="wr-runs" onClick={() => setOpen(!open)}>
            Recent runs <span className="wr-count">{runs.length}</span>
            <span aria-hidden>{open ? "▴" : "▾"}</span>
          </button>
          <section id="wr-runs" className={`wr-panel wr-list ${open ? "on" : ""}`} aria-label="Recent runs">
            <div className="wr-listhead">
              <h2>Recent runs</h2>
              <span className="wr-count">{runs.length}</span>
            </div>
            <label className="wr-field">
              <span>Character</span>
              <select value={character ?? ""} onChange={(e) => go(href({ character: e.target.value || null }))}>
                <option value="">Everyone</option>
                {characters.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.n})
                  </option>
                ))}
              </select>
            </label>
            <input type="search" className="wr-search" aria-label="Search recent runs" placeholder="Find a place or character…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="wr-runs">
              {shown.map((r) => {
                const url = href({ run: r.id });
                return (
                  <li key={r.id}>
                    <Link href={url} prefetch={false} scroll={false} className="wr-run" aria-current={r.id === detail?.id ? "true" : undefined} onClick={(e) => follow(e, url)}>
                      <span className="wr-art" style={{ backgroundImage: r.art }} />
                      <span className="wr-runtext">
                        <b>{r.place}</b>
                        <small>
                          <LocalTime key={r.start} iso={r.start} opts={WHEN} /> · {formatDuration(r.duration)}
                        </small>
                        <small>
                          <span className={r.status === "full" ? "wr-good" : r.status === "wipe" ? "wr-bad" : ""}>
                            {r.killed}
                            {r.total ? `/${r.total}` : ""} bosses
                          </span>
                          {r.wipes ? ` · ${r.wipes} ${r.wipes === 1 ? "wipe" : "wipes"}` : ""}
                        </small>
                        {!character && r.ours.length ? <small className="wr-who">{r.ours.join(", ")}</small> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {!shown.length ? (
                <li className="wr-note">
                  {failed ? "Couldn't load the runs." : runs.length ? "No run matches that." : "No runs here yet."}
                  {query ? (
                    <button type="button" className="wr-text" onClick={() => setQuery("")}>
                      Clear search
                    </button>
                  ) : null}
                </li>
              ) : null}
            </ul>
          </section>
        </aside>

        <div className={`wr-main ${pending ? "wr-pending" : ""}`} aria-busy={pending}>
          {missing && detail ? <Note>That run isn&apos;t stored any more, so here is the latest one.</Note> : null}
          {detail ? (
            <Report
              key={`${detail.id}|${detail.focus.name}`}
              d={detail}
              parses={parses}
              start={linked?.run === detail.id && linked.boss ? { boss: linked.boss, index: linked.pull ?? -1 } : null}
              tab={tab}
              setTab={setTab}
              playerUrl={(name) => href({ run: detail.id, player: name })}
              runUrl={(id) => href({ run: id, player: detail.focus.name })}
              follow={follow}
              go={go}
            />
          ) : (
            <Note>
              {failed
                ? "The runs didn't load just now. They're still stored: refresh the page in a moment."
                : kind === "raids"
                ? "No raid runs logged yet. Raid with the tray app open and it shows up here about an hour after."
                : "No dungeon runs logged yet. Run one with the tray app open and it shows up here about 10 minutes after you leave."}
            </Note>
          )}
        </div>
      </div>
      <ItemTooltips />
    </main>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="wr-panel wr-note">{children}</p>;
}
