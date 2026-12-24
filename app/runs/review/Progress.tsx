"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { formatAmount, formatDuration } from "../../../lib/runs";
import { fixedSpellIcon } from "../../../lib/spellIcons";
import LocalTime from "../../LocalTime";
import type { Detail, Spell } from "./model";

// The Progress tab: goals, this kill beside their best, time spent dead and
// form over their runs here (lib/runProgress.ts works it out)

const DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
const n = (v: number) => Math.round(v).toLocaleString("en-US");

export default function Progress({ d, runUrl, follow }: { d: Detail; runUrl: (id: string) => string; follow: (e: MouseEvent, url: string) => void }) {
  const p = d.progress;
  const unit = d.metric.toUpperCase();
  const word = d.metric === "hps" ? "healing" : "damage";
  const judged = d.focus.role === "dps";
  const top = Math.max(100, ...p.form.map((f) => f.index));
  const lost = p.dead.reduce((t, x) => t + (x.lost ?? 0), 0);
  const to = (id: string, start: string) => (
    <Link href={runUrl(id)} prefetch={false} scroll={false} className="wr-link" onClick={(e) => follow(e, runUrl(id))}>
      <LocalTime key={start} iso={start} opts={DAY} />
    </Link>
  );
  return (
    <>
      <section className="wr-section">
        <h3>Goals for the next run here</h3>
        {p.goals.length ? (
          <ul className="wr-goals">
            {p.goals.map((g) => (
              <li key={g.text}>
                <b>{g.text}</b>
                <small>{g.why}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>{p.kills ? `Nothing to put right from this run.${judged && !p.bosses.length ? ` ${unit} goals start with a second kill of the same boss.` : ""}` : "No boss kills were logged, so there's nothing to aim at yet."}</p>
        )}
        {!judged ? <p>{unit} goals are only set for damage dealers: what a tank or healer does depends on the fight.</p> : null}
      </section>

      {p.since && p.checks.length ? (
        <section className="wr-section">
          <h3>How the last goals went</h3>
          <ul className="wr-goals">
            {p.checks.map((g) => (
              <li key={g.text}>
                <b>
                  <span className={g.met ? "wr-good" : g.met === false ? "wr-bad" : "wr-dash"}>{g.met ? "✓ Done:" : g.met === false ? "✗ Missed:" : "– Not tested:"}</span> {g.text}
                </b>
                <small>{g.got}</small>
              </li>
            ))}
          </ul>
          <p>Worked out from the run on {to(p.since.runId, p.since.start)}.</p>
        </section>
      ) : null}

      {p.bosses.length ? <Beside key={d.id} d={d} to={to} /> : null}

      {p.kills ? (
        <section className="wr-section">
          <h3>Time spent dead on boss kills</h3>
          {p.dead.length ? (
            <>
              <ul className="wr-goals">
                {p.dead.map((x) => (
                  <li key={x.boss}>
                    <b>
                      {x.boss}: dead for {formatDuration(x.down)} of {formatDuration(x.of)}
                    </b>
                    {x.lost ? <small>About {formatAmount(x.lost)} {word} missed</small> : null}
                  </li>
                ))}
              </ul>
              <p>
                {lost ? `An estimate: their ${unit} on that pull while alive, over the time they were down. ` : ""}
                {p.rezzes ? "" : "This run is from before resurrections were logged, so it assumes they stayed down. "}Wipes aren&apos;t counted.
              </p>
            </>
          ) : (
            <p>None: {d.focus.name} was alive to the end of every boss the group killed.</p>
          )}
        </section>
      ) : null}

      {p.form.length ? (
        <section className="wr-section">
          <h3>Form over their runs here</h3>
          <div className="wr-table wr-form">
            <div className="wr-tr wr-th">
              <span>Run</span>
              <span>Boss {unit} against their usual</span>
            </div>
            {[...p.form].reverse().map((f) => (
              <Link key={f.runId} href={runUrl(f.runId)} prefetch={false} scroll={false} className="wr-tr" aria-current={f.runId === d.id ? "true" : undefined} onClick={(e) => follow(e, runUrl(f.runId))}>
                <span>
                  <LocalTime key={f.start} iso={f.start} opts={{ ...DAY, hour: "numeric", minute: "2-digit" }} />
                  {f.gear.length ? <small>New since the run before: {f.gear.join(", ")}</small> : null}
                </span>
                <span className="wr-meter" title={`From ${f.bosses} ${f.bosses === 1 ? "boss" : "bosses"}`}>
                  <i style={{ width: `${(100 * f.index) / top}%` }} />
                  <b>{f.index}%</b>
                </span>
              </Link>
            ))}
          </div>
          <p>
            100% is their middle result on the same bosses, from bosses they&apos;ve killed here at least three times. New gear is epics only, by when they first synced. Group, buffs and kill time move this too, so a rise after new gear isn&apos;t proof the gear did it.
          </p>
        </section>
      ) : null}
    </>
  );
}

function Beside({ d, to }: { d: Detail; to: (id: string, start: string) => React.ReactNode }) {
  const list = d.progress.bosses;
  const goal = d.progress.goals.find((g) => g.kind === "rate")?.boss;
  const [name, setName] = useState(list.find((b) => b.name === goal)?.name ?? list[0].name);
  const b = list.find((x) => x.name === name) ?? list[0];
  const unit = d.metric.toUpperCase();
  const scope = d.pulls[b.index];
  const now = d.metric === "hps" ? scope?.healingSpells : scope?.damageSpells;
  const then = b.best.spells;
  const sum = (l: Spell[]) => {
    const by = new Map<string, Spell>();
    // Ranks of a spell share a name and count as one ability
    for (const s of l) {
      const k = s.pet && !s.name.includes(s.pet) ? `${s.name} (${s.pet})` : s.name;
      const e = by.get(k);
      by.set(k, e ? { ...e, amount: e.amount + s.amount, hits: e.hits + s.hits, crits: e.crits + s.crits } : { ...s });
    }
    return by;
  };
  const [a, c] = [sum(then ?? []), sum(now ?? [])];
  const rate = (s: Spell | undefined, secs: number) => (s ? s.amount / secs : 0);
  const rows = [...new Set([...a.keys(), ...c.keys()])]
    .map((k) => ({ k, then: a.get(k), now: c.get(k), size: Math.max(rate(a.get(k), b.best.seconds), rate(c.get(k), b.seconds)) }))
    .sort((x, y) => y.size - x.size)
    .slice(0, 10);
  const crit = (s: Spell | undefined) => (s?.hits ? `${Math.round((100 * s.crits) / s.hits)}%` : "–");
  const mins = (s: Spell | undefined, secs: number) => (s ? ((s.hits * 60) / secs).toFixed(1) : "–");
  return (
    <section className="wr-section">
      <h3>This kill next to their best</h3>
      <label className="wr-field">
        <span>Boss</span>
        <select value={b.name} onChange={(e) => setName(e.target.value)}>
          {list.map((x) => (
            <option key={x.name} value={x.name}>
              {x.name} ({n(x.now)} now, best {n(x.best.value)})
            </option>
          ))}
        </select>
      </label>
      <dl className="wr-facts wr-big">
        <div>
          <dt>This run</dt>
          <dd className={b.now > b.best.value ? "wr-good" : ""}>{n(b.now)} {unit}</dd>
          <small>{formatDuration(b.seconds)}{b.now > b.best.value ? ", a new best" : ""}</small>
        </div>
        <div>
          <dt>Earlier best</dt>
          <dd>{n(b.best.value)} {unit}</dd>
          <small>{formatDuration(b.best.seconds)}, {to(b.best.runId, b.best.start)}</small>
        </div>
        <div>
          <dt>Their usual</dt>
          <dd>{n(b.usual)} {unit}</dd>
          <small>{b.kills} earlier {b.kills === 1 ? "kill" : "kills"}</small>
        </div>
      </dl>
      {now && then ? (
        <>
          <div className="wr-scroll">
            <table className="wr-beside">
              <thead>
                <tr>
                  <th scope="col" rowSpan={2}>Ability</th>
                  <th scope="colgroup" colSpan={2}>{unit}</th>
                  <th scope="colgroup" colSpan={2}>Hits a minute</th>
                  <th scope="colgroup" colSpan={2}>Crit</th>
                </tr>
                <tr>
                  {[0, 1, 2].flatMap((i) => [<th key={`b${i}`} scope="col">Best</th>, <th key={`n${i}`} scope="col">Now</th>])}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = (r.now ?? r.then)!;
                  const icon = (s.id ? d.icons[s.id] : undefined) ?? fixedSpellIcon(s.name);
                  const [x, y] = [rate(r.then, b.best.seconds), rate(r.now, b.seconds)];
                  const big = Math.abs(y - x) >= Math.max(5, b.best.value * 0.03);
                  return (
                    <tr key={r.k}>
                      <th scope="row">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {icon ? <img src={icon} alt="" width={20} height={20} loading="lazy" /> : null}
                        {r.k}
                      </th>
                      <td>{n(x)}</td>
                      <td className={!big ? "" : y > x ? "wr-good" : "wr-bad"}>{n(y)}</td>
                      <td>{mins(r.then, b.best.seconds)}</td>
                      <td>{mins(r.now, b.seconds)}</td>
                      <td>{crit(r.then)}</td>
                      <td>{crit(r.now)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p>Hits are what landed, not buttons pressed: damage over time counts every tick, and the log doesn&apos;t keep casts or buffs.{Math.min(b.seconds, b.best.seconds) < 45 ? " These are short fights, so a few crits either way change a lot." : ""}</p>
        </>
      ) : (
        <p>{now ? "Their best kill" : "This kill"} is from before abilities were saved for each boss, so only the totals can be compared.</p>
      )}
    </section>
  );
}
