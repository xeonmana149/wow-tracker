"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { formatAmount, formatDuration } from "../../../lib/runs";
import { shortDate, usDate } from "../../../lib/patchNotes";
import LocalTime from "../../LocalTime";
import type { CoachChange, Detail } from "./model";

// The review of the open run: one thing to work on, what went well, and
// what changed since last time (lib/runCoach.ts works it out)

const DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

export default function RunCoach({
  d,
  runUrl,
  follow,
  openPull,
  openProgress,
}: {
  d: Detail;
  runUrl: (id: string) => string;
  follow: (e: MouseEvent, url: string) => void;
  openPull: (boss: number, index: number) => void;
  openProgress: () => void;
}) {
  const { focus, good, since } = d.coach;
  const pull = focus?.pull;
  const done = d.progress.checks.filter((g) => g.met !== null);
  const v = focus?.versus;
  const unit = d.metric.toUpperCase();
  const patched = since ? d.updates.filter((u) => u.date > usDate(since.start) && u.date <= usDate(d.start)) : [];
  return (
    <section className="wr-coach" aria-label="Run review">
      <div className="wr-coachtop">
        <div>
          <h3>{focus ? "Work on next" : "Run review"}</h3>
          {focus ? (
            <>
              <p className="wr-coachlead">{focus.title}</p>
              <p>{focus.why}</p>
              {pull ? (
                <button type="button" className="wr-button" onClick={() => openPull(pull.boss, pull.index)}>
                  {pull.label}
                </button>
              ) : null}
            </>
          ) : (
            <p>{d.bosses.length ? "Nothing in the log stands out to fix." : "No boss fights were logged, so there's nothing to review."}</p>
          )}
        </div>
        {d.progress.goals.length ? (
          <div>
            <h3>Goals for next time</h3>
            <ul>
              {d.progress.goals.map((g) => (
                <li key={g.text}>{g.text}</li>
              ))}
            </ul>
            {done.length ? <p>{done.filter((g) => g.met).length} of {done.length} from last time done</p> : null}
            <button type="button" className="wr-button" onClick={openProgress}>
              See progress
            </button>
          </div>
        ) : null}
        {good.length ? (
          <div>
            <h3>Went well</h3>
            <ul>
              {good.map((g) => (
                <li key={g}>
                  <span className="wr-good" aria-hidden>
                    ✓
                  </span>{" "}
                  {g}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {focus && (focus.deaths.length || v) ? (
        <details>
          <summary>{v ? "The wipe next to the kill" : "What the log recorded"}</summary>
          <div className="wr-coachmore">
            {v ? (
              <Compare
                head={["", "Wipe", "Kill"]}
                rows={[
                  ["Length", formatDuration(v.wipe.length), formatDuration(v.kill.length)],
                  ["Deaths", String(v.wipe.deaths), String(v.kill.deaths)],
                  ["Group damage a second", v.wipe.group.toLocaleString("en-US"), v.kill.group.toLocaleString("en-US")],
                  [`${d.focus.name}'s ${unit}`, v.wipe.rate?.toLocaleString("en-US") ?? "–", v.kill.rate?.toLocaleString("en-US") ?? "–"],
                  ...(v.wipe.kicks != null && v.kill.kicks != null ? [["Interrupts and dispels", String(v.wipe.kicks), String(v.kill.kicks)]] : []),
                ]}
              />
            ) : null}
            {focus.deaths.map((x, i) => (
              <p key={i}>
                <b>{x.name}</b> at {formatDuration(x.into)}
                {x.hits.length ? `, last hits: ${x.hits.map((h) => `${h.spell} ${formatAmount(h.amount)}`).join(", ")}` : ", no hits recorded before it"}
              </p>
            ))}
            <small>
              The log shows what hit people, not why.{v ? " Damage a second also drops as people die, so it's partly the result of a wipe." : ""}
            </small>
          </div>
        </details>
      ) : null}

      {since ? (
        <details>
          <summary>
            Compared with <LocalTime key={since.start} iso={since.start} opts={DAY} />
            {since.rows[0]?.pct != null ? <Shift row={since.rows[0]} /> : null}
          </summary>
          <div className="wr-coachmore">
            <Compare
              head={["", "Then", "Now"]}
              rows={since.rows.map((r) => [<span key="l" title={r.hint}>{r.label}</span>, r.then, <span key="n">{r.now}{r.pct != null ? <Shift row={r} /> : null}</span>])}
            />
            {since.notes.length ? <p>Not quite like for like: {since.notes.join(". ")}.</p> : null}
            {patched.length ? <p>The game changed in between: updates on {patched.map((u) => shortDate(u.date)).join(", ")} touched {[patched.some((u) => u.cls) ? d.focus.cls : null, patched.some((u) => u.place) ? d.place : null].filter(Boolean).join(" and ")}. See the History tab.</p> : null}
            {since.gear.length ? <p>New epics first seen on {d.focus.name} in between: {since.gear.join(", ")}.</p> : null}
            <small>
              Two runs are never the same: pulls, buffs and group all move these.{" "}
              <Link href={runUrl(since.runId)} prefetch={false} scroll={false} className="wr-link" onClick={(e) => follow(e, runUrl(since.runId))}>
                Open that run
              </Link>
            </small>
          </div>
        </details>
      ) : null}
    </section>
  );
}

function Shift({ row }: { row: CoachChange }) {
  const p = Math.round(row.pct ?? 0);
  return (
    <em className={!row.better || Math.abs(p) < 3 ? "wr-flat" : p > 0 ? "wr-good" : "wr-bad"} title={row.label}>
      {p > 0 ? "+" : ""}
      {p}%
    </em>
  );
}

function Compare({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <table className="wr-compare">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} scope="col">
              {h || <span className="sr-only">Measure</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{r[0]}</th>
            <td>{r[1]}</td>
            <td>{r[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
