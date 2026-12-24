"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { characterAvatarUrl, classIcon } from "../../../lib/icons";
import { addToPreBis } from "../../../lib/itemLists";
import { LIST_NAME } from "../../../lib/bisSlots";
import ListToggle from "../../ListToggle";
import { copperToParts } from "../../../lib/money";
import { placeSlug } from "../../../lib/placeSlug";
import { shortDate, usDate, type RunUpdate } from "../../../lib/patchNotes";
import { ROLE_LABEL, ROLE_ORDER } from "../../../lib/runRole";
import { RUN_CLASS_COLORS, formatAmount, formatDuration } from "../../../lib/runs";
import { fixedSpellIcon } from "../../../lib/spellIcons";
import { supabase } from "../../../lib/supabase";
import GameIcon from "../../GameIcon";
import LocalTime from "../../LocalTime";
import WclReportBox from "../../character/[id]/runs/[runId]/WclReportBox";
import BossPortrait from "../BossPortrait";
import RoleIcon from "../RoleIcon";
import Progress from "./Progress";
import RunCoach from "./RunCoach";
import type { Attempt, Boss, Detail, KillRank, Loot, Mark, Member, Parses, Scope, Spell } from "./model";

// One run, for one of its players: bosses, abilities, loot, the group and
// their earlier runs here. Two sources, always labelled: "Tracker" numbers
// are worked out from the tray app's combat log, and parses are Warcraft
// Logs' own. Nothing stands in for a parse Warcraft Logs doesn't have.

export const TABS = ["Bosses", "Progress", "Meters", "Breakdown", "Loot", "Group", "History"] as const;
export type Tab = (typeof TABS)[number];
type ParseState = Parses | "loading" | "failed" | null;
type Follow = (e: MouseEvent, url: string) => void;

const DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
const FULL: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
const Q_COLOR = ["#9d9d9d", "#ffffff", "#1eff00", "#3d94ff", "#c27bff", "#ff8000"];
const PICK: Record<string, string> = { need: "Need", greed: "Greed", de: "Disenchant", pass: "Pass" };
const sameName = (a: string | null, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
const key = (n: string) => n.toLowerCase().replace(/[^a-z]/g, "");
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const pct = (n: number, of: number) => (of > 0 ? (n / of) * 100 : 0);
const colorOf = (cls: string | null) => (cls ? RUN_CLASS_COLORS[cls] : undefined);

// Warcraft Logs' percentile colours, the blue and purple lightened to read on dark
function parseColor(p: number) {
  return p >= 100 ? "#e5cc80" : p >= 99 ? "#f07cbc" : p >= 95 ? "#ff8c1a" : p >= 75 ? "#c27bff" : p >= 50 ? "#4d9dff" : p >= 25 ? "#1eff00" : "#a8a8a8";
}
function Parse({ n, title }: { n: number | null | undefined; title?: string }) {
  if (n == null) return <span className="wr-dash" title={title ?? "No parse on Warcraft Logs"}>–</span>;
  return (
    <b style={{ color: parseColor(n) }} title={title}>
      {Math.floor(n)}
    </b>
  );
}
function Out({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className ?? "wr-link"}>
      {children} ↗
    </a>
  );
}
function money(copper: number) {
  const { gold, silver, copper: c } = copperToParts(Math.round(copper));
  return [gold ? `${gold}g` : "", silver ? `${silver}s` : "", !gold && c ? `${c}c` : ""].filter(Boolean).join(" ") || "0c";
}
function Delta({ now, was, title }: { now: number; was: number; title?: string }) {
  const d = Math.round(now - was);
  return (
    <span className={d > 0 ? "wr-good" : d < 0 ? "wr-bad" : "wr-dash"} title={title}>
      {d > 0 ? "+" : ""}
      {d.toLocaleString("en-US")}
    </span>
  );
}
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
  return (
    <div className="wr-choice" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function CopyLink({ url, text }: { url: string; text: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <button type="button" className="wr-text wr-copy" onClick={() => navigator.clipboard.writeText(location.origin + url).then(() => setSaid("Copied"), () => setSaid("Couldn't copy"))}>
      <span aria-live="polite">{said ?? text}</span>
    </button>
  );
}

export default function Report({
  d,
  parses,
  start,
  tab,
  setTab,
  playerUrl,
  runUrl,
  follow,
  go,
}: {
  d: Detail;
  start: { boss: number; index: number } | null; // the fight a copied link opens
  parses: ParseState;
  tab: Tab;
  setTab: (t: Tab) => void;
  playerUrl: (name: string) => string;
  runUrl: (id: string) => string;
  follow: Follow;
  go: (url: string) => void;
}) {
  // A pull the review pointed at, for the boss list to open
  const [jump, setJump] = useState<{ boss: number; index: number; n: number } | null>(start && { ...start, n: 1 });
  const me = d.focus;
  const unit = d.metric.toUpperCase();
  const rate = me[d.metric];
  const team = d.roster.reduce((n, p) => n + (d.metric === "hps" ? p.healing : p.damage), 0);
  const won = d.loot?.filter((l) => sameName(l.roll?.winner ?? null, me.name)).length;
  const live = typeof parses === "object" ? parses : null;
  const inRun = live ? Object.values(live.pulls) : [];
  const runParse = inRun.length ? inRun.reduce((n, p) => n + p.percent, 0) / inRun.length : null;
  const others = d.history.visits.filter((v) => v.id !== d.id);
  const before = others.find((v) => v.start < d.start);
  const isBest = others.length > 0 && d.history.best?.runId === d.id;

  const stats: { label: string; value: ReactNode; note: ReactNode; to: Tab }[] = [
    {
      label: `${unit} over the run`,
      value: rate.toLocaleString("en-US"),
      note: isBest ? <span className="wr-good">★ Best here</span> : before ? <><Delta now={rate} was={before.rate} /> vs last run here</> : `${Math.round(pct(d.metric === "hps" ? me.healing : me.damage, team))}% of the group`,
      to: "Breakdown",
    },
    { label: "Bosses killed", value: d.total ? `${d.killed}/${d.total}` : String(d.killed), note: `${formatDuration(d.bossSeconds)} on bosses`, to: "Bosses" },
    { label: "Wipes", value: String(d.wipes), note: plural(d.roster.reduce((n, p) => n + p.deaths, 0), "group death"), to: "Bosses" },
    d.wcl
      ? {
          label: "Average parse",
          value: parses === "loading" ? "…" : <Parse n={runParse} />,
          note: parses === "loading" ? "Asking Warcraft Logs" : inRun.length
            ? `${plural(inRun.length, "ranked kill")}, this raid`
            : live?.status === "ok"
              ? "None on Warcraft Logs"
              : "Warcraft Logs didn't answer",
          to: "Bosses",
        }
      : { label: "Rolls won", value: won ?? "–", note: d.loot ? plural(d.loot.length, "item") + " seen" : "No loot recorded", to: "Loot" },
  ];

  return (
    <article className="wr-panel wr-report">
      <header className="wr-hero" style={{ backgroundImage: `linear-gradient(90deg, rgba(15,12,8,.95), rgba(15,12,8,.55) 60%, rgba(15,12,8,.25)), ${d.hero}` }}>
        <div className="wr-herotop">
          <span className={`wr-status ${d.status}`} title={d.missing.length ? `Not killed: ${d.missing.join(", ")}` : undefined}>
            {d.statusLabel}
          </span>
          <Link href={d.url} className="wr-button">
            Full report →
          </Link>
        </div>
        <h2>{d.place}</h2>
        <p>
          <LocalTime key={d.start} iso={d.start} opts={FULL} /> · {formatDuration(d.duration)} · {plural(d.size, "player")}
          {d.loggedBy.length ? ` · logged by ${d.loggedBy.join(" and ")}` : ""}
        </p>
      </header>

      <div className="wr-person">
        <GameIcon src={characterAvatarUrl(me.id)} name={me.cls ? classIcon(me.cls) : null} label={me.cls ?? me.name} size={42} round />
        <div className="wr-personname">
          <label>
            <span className="sr-only">Player to inspect</span>
            <select value={me.name} style={{ color: colorOf(me.cls) }} onChange={(e) => go(playerUrl(e.target.value))}>
              {[...d.roster]
                .sort((a, b) => Number(!!b.id) - Number(!!a.id) || a.name.localeCompare(b.name))
                .map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                    {p.id ? " ★" : ""}
                  </option>
                ))}
            </select>
          </label>
          <small>
            {me.role ? <RoleIcon role={me.role} size={14} /> : null}
            {[me.level ? `Lv ${me.level}` : null, me.spec, me.cls].filter(Boolean).join(" ") || "Class unknown"}
            {me.id ? (
              <Link href={`/character/${me.id}`} className="wr-link">
                Character page
              </Link>
            ) : null}
          </small>
        </div>
        {d.rewards ? (
          <dl className="wr-rewards">
            <div>
              <dt>{d.rewards.runs > 1 ? `Gold, ${d.rewards.runs} runs` : "Gold"}</dt>
              <dd className="wr-gold">{money(d.rewards.money)}</dd>
            </div>
            {d.rewards.xp ? (
              <div>
                <dt>XP</dt>
                <dd>{d.rewards.xp.toLocaleString("en-US")}</dd>
              </div>
            ) : null}
            {d.rewards.rep.slice(0, 2).map((r) => (
              <div key={r.name}>
                <dt>{r.name}</dt>
                <dd className={r.n > 0 ? "wr-good" : "wr-bad"}>
                  {r.n > 0 ? "+" : ""}
                  {r.n.toLocaleString("en-US")} rep
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <div className="wr-stats">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => setTab(s.to)}>
            <span>{s.label}</span>
            <strong>{s.value}</strong>
            <small>{s.note}</small>
          </button>
        ))}
      </div>

      <RunCoach
        d={d}
        runUrl={runUrl}
        follow={follow}
        openProgress={() => setTab("Progress")}
        openPull={(boss, index) => {
          setTab("Bosses");
          setJump({ boss, index, n: (jump?.n ?? 0) + 1 });
        }}
      />

      <div className="wr-tabs" role="group" aria-label="Parts of the run">
        {TABS.map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Bosses" ? (
        <Bosses key={jump?.n ?? 0} jump={jump} playerUrl={playerUrl} d={d} parses={parses} runUrl={runUrl} follow={follow} />
      ) : tab === "Progress" ? (
        <Progress key={d.id} d={d} runUrl={runUrl} follow={follow} />
      ) : tab === "Meters" ? (
        <Meters key={d.id} d={d} playerUrl={playerUrl} follow={follow} />
      ) : tab === "Breakdown" ? (
        <Breakdown d={d} playerUrl={playerUrl} follow={follow} />
      ) : tab === "Loot" ? (
        <LootTab d={d} />
      ) : tab === "Group" ? (
        <Group d={d} parses={live} playerUrl={playerUrl} follow={follow} />
      ) : (
        <History d={d} parses={live} runUrl={runUrl} follow={follow} />
      )}
      <p className="wr-share">
        <CopyLink key={tab} url={`${playerUrl(me.name)}&part=${tab}`} text={`Copy link to ${me.name}'s ${tab.toLowerCase()}`} />
      </p>
    </article>
  );
}

/* ---------- Bosses ---------- */

function WclBar({ d, parses }: { d: Detail; parses: ParseState }) {
  const live = typeof parses === "object" ? parses : null;
  const kills = d.bosses.filter((b) => b.killed).length;
  const ranked = live ? Object.keys(live.pulls).length : 0;
  const text =
    parses === "loading"
      ? "Asking Warcraft Logs for parses…"
      : !live || live.status === "busy"
        ? "Warcraft Logs didn't answer. The site can only ask it so much each hour, so try again a little later."
        : live.status === "off"
          ? "Warcraft Logs isn't set up on this site."
          : ranked
            ? `${ranked} of ${plural(kills, "kill")} ranked for ${d.focus.name}`
            : Object.keys(live.fights).length
              ? `This raid is on Warcraft Logs, but it has no ${d.metric.toUpperCase()} parse for ${d.focus.name} in it.`
              : "This raid isn't on Warcraft Logs, so it has no parses.";
  return (
    <section className="wr-wcl">
      <div className="wr-row">
        <b>Warcraft Logs</b>
        <span aria-live="polite">{text}</span>
        {live?.profile ? <Out href={live.profile}>Profile</Out> : null}
      </div>
      {live?.bestAvg != null ? (
        <p>
          All {d.place} kills: best average <Parse n={live.bestAvg} /> · median average <Parse n={live.medianAvg} /> · {plural(live.kills, "ranked kill")}
        </p>
      ) : null}
      {live?.status === "ok" && !live.history && ranked ? <p>Personal bests and older kills are only looked up for characters on this site.</p> : null}
      {live?.status === "ok" && live.history && !live.profile && ranked ? <p>Personal bests didn&apos;t load this time. Try again a little later.</p> : null}
      {d.wcl ? <WclReportBox runId={d.id} code={d.wcl.report} memberIds={d.wcl.memberIds} /> : null}
    </section>
  );
}

function Bosses({ d, parses, runUrl, playerUrl, follow, jump }: { playerUrl: (name: string) => string; jump: { boss: number; index: number } | null; d: Detail; parses: ParseState; runUrl: (id: string) => string; follow: Follow }) {
  const target = jump ? d.bosses.find((b) => b.id === jump.boss) : null;
  const [open, setOpen] = useState<string | null>(target ? `${target.id}-${target.name}` : null);
  const [show, setShow] = useState<"all" | "wipes">("all");
  useEffect(() => {
    if (jump) document.querySelector(".wr-open")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [jump]);
  const live = typeof parses === "object" ? parses : null;
  const raid = d.kind === "raids";
  const unit = d.metric.toUpperCase();
  const at = (b: Boss) => b.attempts.find((a) => a.index === b.shown) ?? b.attempts[b.attempts.length - 1];
  const top = Math.max(1, ...d.bosses.map((b) => at(b)?.rate ?? 0));
  const list = show === "wipes" ? d.bosses.filter((b) => b.attempts.some((a) => !a.kill)) : d.bosses;
  const wiped = d.bosses.filter((b) => b.attempts.some((a) => !a.kill)).length;
  return (
    <>
      {raid ? <WclBar d={d} parses={parses} /> : null}
      {wiped ? (
        <div className="wr-bar">
          <Choice label="Bosses to show" value={show} onChange={setShow} options={[["all", `All bosses ${d.bosses.length}`], ["wipes", `With wipes ${wiped}`]]} />
        </div>
      ) : null}
      {!d.bosses.length ? <p className="wr-note">No boss fights were logged in this run.</p> : null}
      {list.length ? (
        <div className={`wr-table wr-bosses ${raid ? "raid" : ""}`}>
          <div className="wr-tr wr-th">
            <span>Boss</span>
            <span>Pulls</span>
            <span>Time</span>
            <span title="From the tray app's combat log, over the fight">{unit}</span>
            {raid ? (
              <>
                <span title="Warcraft Logs percentile for this kill, on the day">Parse</span>
                <span title="Best Warcraft Logs percentile on this boss, from any raid">Best</span>
              </>
            ) : (
              <span title="Against the last kill before this one">vs last</span>
            )}
          </div>
          {list.map((b) => {
            const a = at(b);
            const k = `${b.id}-${b.name}`;
            const on = open === k;
            const p = live?.pulls[b.shown];
            const history = live?.bosses.find((x) => x.id === b.id || key(x.name) === key(b.name));
            const record = b.killed && a?.rate != null && !!b.best && a.rate > b.best.value;
            return (
              <div key={k} className={on ? "wr-open" : ""}>
                <button type="button" className="wr-tr" aria-expanded={on} onClick={() => setOpen(on ? null : k)}>
                  <span className="wr-name">
                    <i className={b.killed ? "wr-kill" : "wr-wipe"} aria-label={b.killed ? "Killed" : "Not killed"} role="img">
                      {b.killed ? "✓" : "✕"}
                    </i>
                    <span>
                      {b.name}
                      {record ? <em title={`Their best ${unit} on this boss so far`}>★ Best yet</em> : null}
                    </span>
                  </span>
                  <span>{b.attempts.length}</span>
                  <span>{a ? formatDuration(a.duration) : "–"}</span>
                  <span className="wr-meter">
                    <i style={{ width: `${pct(a?.rate ?? 0, top)}%` }} />
                    <b>{a?.rate?.toLocaleString("en-US") ?? "–"}</b>
                  </span>
                  {raid ? (
                    <>
                      <span>{parses === "loading" ? <span className="wr-dash">…</span> : <Parse n={p?.percent} />}</span>
                      <span>{parses === "loading" ? <span className="wr-dash">…</span> : <Parse n={history?.best} />}</span>
                    </>
                  ) : (
                    <span>{b.killed && b.last && a?.rate != null ? <Delta now={a.rate} was={b.last.value} /> : <span className="wr-dash">–</span>}</span>
                  )}
                </button>
                {on ? <BossDetail pull={jump?.boss === b.id && b.attempts.some((x) => x.index === jump.index) ? jump.index : null} url={playerUrl(d.focus.name)} d={d} b={b} live={live} history={history} runUrl={runUrl} follow={follow} /> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      {d.missing.length ? <p className="wr-note">Not killed: {d.missing.join(", ")}.</p> : null}
      <p className="wr-note">
        {unit} is the tracker&apos;s own number, from the tray app&apos;s combat log: {d.metric === "hps" ? "healing" : "damage"} over the length of the fight.
        {raid ? " Parse and Best are Warcraft Logs percentiles, and stay blank for kills it hasn't ranked." : " Dungeons have no Warcraft Logs parses."}
      </p>
    </>
  );
}

function MarkLink({ m, text, runUrl, follow }: { m: Mark; text: string; runUrl: (id: string) => string; follow: Follow }) {
  const url = runUrl(m.runId);
  return (
    <Link href={url} prefetch={false} scroll={false} className="wr-link" onClick={(e) => follow(e, url)}>
      {text}, <LocalTime key={m.start} iso={m.start} opts={DAY} />
    </Link>
  );
}

function BossDetail({
  d,
  b,
  live,
  history,
  runUrl,
  follow,
  pull,
  url,
}: {
  pull: number | null;
  url: string; // this run and player
  d: Detail;
  b: Boss;
  live: Parses | null;
  history: Parses["bosses"][number] | undefined;
  runUrl: (id: string) => string;
  follow: Follow;
}) {
  const [index, setIndex] = useState(pull ?? b.shown);
  const unit = d.metric.toUpperCase();
  const a = b.attempts.find((x) => x.index === index) ?? b.attempts[0];
  const scope = d.pulls[a.index];
  const p = live?.pulls[a.index];
  const wcl = live?.fights[a.index];
  return (
    <section className="wr-detail">
      <div className="wr-bosshead">
        <BossPortrait name={b.name} fallback={b.image} />
        <div>
          <p>
            <b className={a.kill ? "wr-good" : "wr-bad"}>{a.kill ? "Kill" : a.fullWipe ? "Full wipe" : "Wipe"}</b> in {formatDuration(a.duration)}, {formatDuration(a.into)} into the run ·{" "}
            {plural(a.groupDeaths, "death")}
            {a.deaths ? ` (${a.deaths} ${d.focus.name})` : ""}
          </p>
          <p>
            {a.amount != null ? (
              <>
                {d.focus.name}: {formatAmount(a.amount)} {d.metric === "hps" ? "healing" : "damage"}, {a.share?.toFixed(1)}% of the group&apos;s
              </>
            ) : (
              `${d.focus.name} wasn't in this fight.`
            )}
          </p>
          {!a.kill && a.firstDeath ? (
            <p>
              First to die: {a.firstDeath.name}
              {a.firstDeath.spell ? `, to ${a.firstDeath.spell}` : ""}
              {a.firstDeath.killer && a.firstDeath.killer !== a.firstDeath.spell ? ` (${a.firstDeath.killer})` : ""}
            </p>
          ) : null}
        </div>
      </div>
      {b.attempts.length > 1 ? <Pulls list={b.attempts} index={a.index} setIndex={setIndex} /> : null}
      <CopyLink key={a.index} url={`${url}&boss=${b.id}&pull=${a.index}`} text="Copy link to this fight" />

      <dl className="wr-facts">
        {p ? <RankFacts p={p} unit={unit} /> : null}
        <div>
          <dt>Before this run</dt>
          <dd>
            {b.kills || b.wipes ? (
              <>
                {plural(b.kills, "kill")}, {plural(b.wipes, "wipe")}
              </>
            ) : (
              "First time on this boss"
            )}
          </dd>
        </div>
        {b.best ? (
          <div>
            <dt>Earlier best {unit} (tracker)</dt>
            <dd>
              <MarkLink m={b.best} text={b.best.value.toLocaleString("en-US")} runUrl={runUrl} follow={follow} />
            </dd>
          </div>
        ) : null}
        {b.fastest ? (
          <div>
            <dt>Earlier fastest kill</dt>
            <dd>
              <MarkLink m={b.fastest} text={formatDuration(b.fastest.value)} runUrl={runUrl} follow={follow} />
            </dd>
          </div>
        ) : null}
      </dl>
      {history?.ranks.length ? <Ranks list={history.ranks} unit={unit} now={p?.at ?? null} median={history.median} d={d} boss={b.name} /> : null}
      <Spells list={d.metric === "hps" ? scope?.healingSpells : scope?.damageSpells} total={d.metric === "hps" ? scope?.healing : scope?.damage} icons={d.icons} max={6} />
      <div className="wr-row">
        <Link href={`${d.url}?pull=${a.index}#performance`} className="wr-link">
          Whole group on this fight →
        </Link>
        {wcl ? <Out href={wcl}>This fight on Warcraft Logs</Out> : null}
        <Out href={b.url}>{b.name} on Wowhead</Out>
      </div>
    </section>
  );
}

function Pulls({ list, index, setIndex }: { list: Attempt[]; index: number; setIndex: (n: number) => void }) {
  return (
    <div className="wr-choice wr-pulls" role="group" aria-label="Pulls">
      {list.map((a) => (
        <button key={a.index} type="button" aria-pressed={a.index === index} onClick={() => setIndex(a.index)}>
          #{a.n} <span className={a.kill ? "wr-good" : "wr-bad"}>{a.kill ? "Kill" : a.fullWipe ? "Full wipe" : "Wipe"}</span> {formatDuration(a.duration)}
        </button>
      ))}
    </div>
  );
}

function RankFacts({ p, unit }: { p: KillRank; unit: string }) {
  return (
    <>
      <div>
        <dt>Parse on the day</dt>
        <dd>
          <Parse n={p.percent} /> {p.pool ? <small>of {p.pool.toLocaleString("en-US")} parses</small> : null}
        </dd>
      </div>
      {p.today != null ? (
        <div>
          <dt>Same kill today</dt>
          <dd>
            <Parse n={p.today} />
          </dd>
        </div>
      ) : null}
      <div>
        <dt>Warcraft Logs {unit}</dt>
        <dd>
          {Math.round(p.amount).toLocaleString("en-US")} {p.spec ? <small>{p.spec}</small> : null}
        </dd>
      </div>
    </>
  );
}

// Every ranked kill of one boss, newest first
function Ranks({ list, unit, now, median, d, boss }: { list: KillRank[]; unit: string; now: number | null; median: number | null; d: Detail; boss: string }) {
  const updates = d.updates;
  const best = Math.max(...list.map((r) => r.percent));
  return (
    <div className="wr-ranks">
      <h3>
        Ranked kills on Warcraft Logs {median != null ? <small>median {Math.floor(median)}</small> : null}
      </h3>
      <div className="wr-table">
        <div className="wr-tr wr-th">
          <span>Kill</span>
          <span>On the day</span>
          <span>Today</span>
          <span>{unit}</span>
          <span>Time</span>
          <span>Fight</span>
        </div>
        {list.slice(0, 12).map((r, i) => (
          <Fragment key={r.at}>
          <div className="wr-tr">
            <span>
              <LocalTime iso={new Date(r.at).toISOString()} opts={DAY} />
              {now === r.at ? <em>this run</em> : null}
              {r.percent === best && list.length > 1 ? <em>★ best</em> : null}
            </span>
            <span>
              <Parse n={r.percent} />
            </span>
            <span>
              <Parse n={r.today} title="Warcraft Logs gives no figure for today" />
            </span>
            <span>{Math.round(r.amount).toLocaleString("en-US")}</span>
            <span>{formatDuration(r.seconds)}</span>
            <span>{r.url ? <Out href={r.url}>Open</Out> : "–"}</span>
          </div>
          {i < Math.min(list.length, 12) - 1 ? <Updates list={between(updates, new Date(list[i + 1].at).toISOString(), new Date(r.at).toISOString())} d={d} boss={boss} /> : null}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

// The game updates dated after one run and up to the day of the next
function between(list: RunUpdate[], older: string, newer: string) {
  const [from, to] = [usDate(older), usDate(newer)];
  return list.filter((u) => u.date > from && u.date <= to).reverse();
}

// A line between two runs: what Blizzard changed in between for this class
// and place. Opens to the notes themselves.
function Updates({ list, d, boss }: { list: RunUpdate[]; d: Detail; boss?: string }) {
  const shown = boss ? list.filter((u) => u.cls || u.bosses.some((b) => key(b) === key(boss))) : list;
  if (!shown.length) return null;
  return (
    <>
      {shown.map((u) => {
        const onBoss = boss && u.bosses.some((b) => key(b) === key(boss));
        const notes = boss ? u.notes.filter((n) => /^class/i.test(n.path[0]) || n.path.slice(2).some((x) => key(x) === key(boss))) : u.notes;
        const about = [u.cls ? `${u.cls} ${d.focus.cls}` : "", boss ? (onBoss ? boss : "") : u.place ? `${u.place} ${d.place}` : ""].filter(Boolean).join(", ");
        return (
          <details key={u.date} className="wr-update">
            <summary>
              <b>◆ {shortDate(u.date)} game update</b> {u.announced ? `${u.announced} (announced)` : `${about} ${boss && !u.cls ? "changed" : u.cls + (boss ? 0 : u.place) === 1 ? "change" : "changes"}`}
            </summary>
            <ul>
              {notes.slice(0, 15).map((n, i) => (
                <li key={i}>
                  {n.path.length > 1 ? <b>{n.path.slice(1).join(", ")}: </b> : null}
                  {n.text}
                </li>
              ))}
            </ul>
            <p>
              {notes.length > 15 ? `And ${notes.length - 15} more. ` : ""}
              <Out href={u.url}>Blizzard&apos;s patch notes</Out>
            </p>
          </details>
        );
      })}
    </>
  );
}

/* ---------- Breakdown ---------- */

function Spells({ list, total, icons, max }: { list: Spell[] | null | undefined; total: number | undefined; icons: Record<number, string>; max?: number }) {
  const [sort, setSort] = useState<"amount" | "hits" | "crit" | "max">("amount");
  if (list === null) return <p className="wr-note">This run is from before abilities were saved for each boss. The whole run still has them.</p>;
  if (!list?.length || !total) return <p className="wr-note">Nothing recorded.</p>;
  const by = (s: Spell) => (sort === "crit" ? pct(s.crits, s.hits) : s[sort]);
  const rows = [...list].sort((a, b) => b.amount - a.amount).slice(0, max).sort((a, b) => by(b) - by(a));
  const heads = [["amount", "Amount"], ["hits", "Hits"], ["crit", "Crit"], ["max", "Biggest"]] as const;
  return (
    <div className="wr-table wr-spells">
      <div className="wr-tr wr-th">
        <span>Ability</span>
        <span>Share</span>
        {heads.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} title={`Sort by ${label.toLowerCase()}`}>
            {label}
            {sort === k ? " ↓" : ""}
          </button>
        ))}
      </div>
      {rows.map((s, i) => {
        const icon = (s.id ? icons[s.id] : undefined) ?? fixedSpellIcon(s.name);
        const share = pct(s.amount, total);
        return (
          <div key={`${s.id}|${s.name}|${i}`} className="wr-tr">
            <span className="wr-name">
              {icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={icon} alt="" width={24} height={24} loading="lazy" />
              ) : (
                <i className="wr-noicon" />
              )}
              <span>
                {s.id ? (
                  <a href={`https://www.wowhead.com/forever/spell=${s.id}`} data-wowhead={`spell=${s.id}&domain=forever`} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
                {s.pet && !s.name.includes(s.pet) ? <small> ({s.pet})</small> : null}
              </span>
            </span>
            <span>{share.toFixed(1)}%</span>
            <span>{formatAmount(s.amount)}</span>
            <span>{s.hits.toLocaleString("en-US")}</span>
            <span>{s.hits ? Math.round(pct(s.crits, s.hits)) : 0}%</span>
            <span>{s.max ? formatAmount(s.max) : "–"}</span>
            <i className="wr-line" style={{ width: `${Math.min(100, share)}%` }} />
          </div>
        );
      })}
    </div>
  );
}

function Breakdown({ d, playerUrl, follow }: { d: Detail; playerUrl: (n: string) => string; follow: Follow }) {
  const [what, setWhat] = useState<"damage" | "healing" | "taken">(d.metric === "hps" ? "healing" : "damage");
  const [at, setAt] = useState("all");
  const s: Scope = at === "all" ? d.whole : d.pulls[Number(at)] ?? d.whole;
  const total = s[what];
  const team = s.group.reduce((n, p) => n + p[what], 0);
  const list = what === "damage" ? s.damageSpells : what === "healing" ? s.healingSpells : s.takenFrom;
  const hits = list?.reduce((n, x) => n + x.hits, 0) ?? 0;
  const crits = list?.reduce((n, x) => n + x.crits, 0) ?? 0;
  const rows = [...s.group].filter((p) => p[what] > 0).sort((a, b) => b[what] - a[what]);
  const clsOf = new Map(d.roster.map((p) => [p.name, p.cls]));
  const pets = list?.filter((x) => x.pet).reduce((n, x) => n + x.amount, 0) ?? 0;
  return (
    <>
      <div className="wr-bar">
        <Choice label="What to break down" value={what} onChange={setWhat} options={[["damage", "Damage"], ["healing", "Healing"], ["taken", "Damage taken"]]} />
        <label className="wr-field">
          <span>Fight</span>
          <select value={at} onChange={(e) => setAt(e.target.value)}>
            <option value="all">Whole run, trash included</option>
            {d.bosses.flatMap((b) =>
              b.attempts.map((a) => (
                <option key={a.index} value={a.index}>
                  {b.name}
                  {b.attempts.length > 1 ? ` #${a.n}` : ""} ({a.kill ? "kill" : "wipe"}, {formatDuration(a.duration)})
                </option>
              ))
            )}
          </select>
        </label>
      </div>
      <dl className="wr-facts wr-big">
        <div>
          <dt>{what === "taken" ? "Taken" : what === "healing" ? "Healing done" : "Damage done"}</dt>
          <dd>{formatAmount(total)}</dd>
        </div>
        <div>
          <dt>{what === "taken" ? "Taken a second" : what === "healing" ? "HPS" : "DPS"}</dt>
          <dd>{s.seconds > 0 ? Math.round(total / s.seconds).toLocaleString("en-US") : "–"}</dd>
        </div>
        <div>
          <dt>Share of the group</dt>
          <dd>{team ? `${pct(total, team).toFixed(1)}%` : "–"}</dd>
        </div>
        {what !== "taken" ? (
          <div>
            <dt>Hits that crit</dt>
            <dd>{hits ? `${pct(crits, hits).toFixed(1)}%` : "–"}</dd>
          </div>
        ) : null}
        {pets > 0 && what === "damage" ? (
          <div>
            <dt>From pets and totems</dt>
            <dd>{pct(pets, total).toFixed(1)}%</dd>
          </div>
        ) : null}
        {what === "healing" && at === "all" && d.overheal > 0 ? (
          <div>
            <dt>Overhealing</dt>
            <dd>{pct(d.overheal, d.overheal + d.whole.healing).toFixed(1)}%</dd>
          </div>
        ) : null}
      </dl>
      <Spells key={`${what}${at}`} list={list} total={total} icons={d.icons} />
      {rows.length ? (
        <section className="wr-section">
          <h3>{what === "taken" ? "Who took the damage" : "Who did what share"}</h3>
          <ul className="wr-shares">
            {rows.map((p) => {
              const url = playerUrl(p.name);
              const mine = sameName(p.name, d.focus.name);
              return (
                <li key={p.name}>
                  <Link href={url} prefetch={false} scroll={false} onClick={(e) => follow(e, url)} aria-current={mine ? "true" : undefined}>
                    <i style={{ width: `${pct(p[what], rows[0][what])}%`, background: colorOf(clsOf.get(p.name) ?? null) ?? "#8a8a8a" }} />
                    <b style={{ color: colorOf(clsOf.get(p.name) ?? null) }}>{p.name}</b>
                    <span>{formatAmount(p[what])}</span>
                    <span>{pct(p[what], team).toFixed(1)}%</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {at === "all" && d.consumables.length ? <p className="wr-note">Used: {d.consumables.map((c) => (c.n > 1 ? `${c.name} ×${c.n}` : c.name)).join(", ")}.</p> : null}
      <p className="wr-note">
        From the tray app&apos;s combat log. {at === "all" ? "Over the whole run, only the time they were actually fighting counts." : "Rates here are over the length of this fight."}
      </p>
    </>
  );
}

/* ---------- Meters ---------- */

// The whole group side by side (2026-12-22, "can we have this for the raids
// too?" about the full report's three cards): damage, healing and damage
// taken, for the run or one fight. A name opens their abilities in place.
const METERS = [
  { key: "damage", title: "Damage done", unit: "DPS" },
  { key: "healing", title: "Healing", unit: "HPS" },
  { key: "taken", title: "Damage taken", unit: "" },
] as const;

function Meters({ d, playerUrl, follow }: { d: Detail; playerUrl: (n: string) => string; follow: Follow }) {
  const [at, setAt] = useState("all");
  const fight = at === "all" ? null : d.pulls[Number(at)] ?? null;
  const who = new Map(d.roster.map((p) => [p.name, p]));
  const people = fight ? fight.group : d.roster;
  return (
    <>
      <div className="wr-bar">
        <label className="wr-field">
          <span>Fight</span>
          <select value={at} onChange={(e) => setAt(e.target.value)}>
            <option value="all">Whole run, trash included</option>
            {d.bosses.flatMap((b) =>
              b.attempts.map((a) => (
                <option key={a.index} value={a.index}>
                  {b.name}
                  {b.attempts.length > 1 ? ` #${a.n}` : ""} ({a.kill ? "kill" : "wipe"}, {formatDuration(a.duration)})
                </option>
              ))
            )}
          </select>
        </label>
      </div>
      <div className="wr-meters">
        {METERS.map((m) => {
          const rows = people.filter((p) => p[m.key] > 0).sort((a, b) => b[m.key] - a[m.key]);
          const total = rows.reduce((n, p) => n + p[m.key], 0);
          return (
            <section key={m.key}>
              <h3>
                {m.title} <small>{formatAmount(total)} total</small>
              </h3>
              {rows.length === 0 ? <p className="wr-dash">None.</p> : null}
              {rows.map((p) => {
                const info = who.get(p.name);
                const color = colorOf(info?.cls ?? null);
                const rate = !m.unit ? null : fight ? p[m.key] / Math.max(1, fight.seconds) : (m.key === "damage" ? info?.dps : info?.hps) ?? null;
                const list = d.meters[p.name]?.[m.key] ?? [];
                const url = playerUrl(p.name);
                const line = (
                  <>
                    <i style={{ width: `${pct(p[m.key], rows[0][m.key])}%`, background: color ?? "#8a8a8a" }} />
                    {info?.role ? <RoleIcon role={info.role} size={14} /> : <span className="wr-noicon" />}
                    <b style={{ color }}>{p.name}</b>
                    <span>{formatAmount(p[m.key])}</span>
                    {rate != null ? (
                      <span className="wr-rate">
                        {Math.round(rate).toLocaleString("en-US")} {m.unit}
                      </span>
                    ) : null}
                    <span className="wr-pct">{Math.round(pct(p[m.key], total))}%</span>
                  </>
                );
                return fight ? (
                  <Link key={p.name} href={url} prefetch={false} scroll={false} onClick={(e) => follow(e, url)} className="wr-gbar" title={`See how ${p.name} did`}>
                    {line}
                  </Link>
                ) : (
                  <details key={p.name}>
                    <summary className="wr-gbar" title={`Show ${p.name}'s ${m.key === "taken" ? "damage taken by source" : "abilities"}`}>
                      {line}
                      <span className="wr-caret">▾</span>
                    </summary>
                    <ul>
                      {list.map((s, i) => {
                        const icon = (s.id ? d.icons[s.id] : undefined) ?? fixedSpellIcon(s.name);
                        return (
                          <li key={`${s.id}|${s.name}|${i}`} title={`${plural(s.hits, "hit")}, ${Math.round(pct(s.crits, s.hits))}% crit, biggest ${formatAmount(s.max)}`}>
                            {icon ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={icon} alt="" width={18} height={18} loading="lazy" />
                            ) : (
                              <i className="wr-noicon" />
                            )}
                            <b>
                              {s.name}
                              {s.pet && !s.name.includes(s.pet) ? <small> ({s.pet})</small> : null}
                            </b>
                            <span>{formatAmount(s.amount)}</span>
                            <span className="wr-pct">{Math.round(pct(s.amount, p[m.key]))}%</span>
                          </li>
                        );
                      })}
                      <li>
                        <Link href={url} prefetch={false} scroll={false} onClick={(e) => follow(e, url)} className="wr-link">
                          Inspect {p.name}
                        </Link>
                      </li>
                    </ul>
                  </details>
                );
              })}
            </section>
          );
        })}
      </div>
      <p className="wr-note">
        {fight
          ? "This fight only, over its full length. Click a player to inspect them."
          : "Click a player for their biggest abilities, or pick a fight above. DPS and HPS count only the time each player was actually fighting."}{" "}
        From the tray app&apos;s combat log.
      </p>
    </>
  );
}

/* ---------- Loot ---------- */

function Item({ item, id, color, icon }: { item: string; id: number | null; color: string; icon: string | null | undefined }) {
  return (
    <span className="wr-item">
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" width={26} height={26} loading="lazy" />
      ) : (
        <i className="wr-noicon" />
      )}
      {id ? (
        <a href={`https://www.wowhead.com/forever/item=${id}`} data-wowhead={`item=${id}&domain=forever`} target="_blank" rel="noreferrer" style={{ color }}>
          {item}
        </a>
      ) : (
        <b style={{ color }}>{item}</b>
      )}
    </span>
  );
}

function LootTab({ d }: { d: Detail }) {
  const me = d.focus.name;
  const mine = (d.loot ?? []).filter((l) => sameName(l.who, me));
  const rolled = (d.loot ?? []).filter((l) => l.roll?.rows.some((r) => sameName(r.name, me)));
  const [show, setShow] = useState<"mine" | "rolled" | "all">(mine.length ? "mine" : "all");
  const [owner, setOwner] = useState(false);
  const [added, setAdded] = useState<Record<number, string>>({});
  const ownerId = d.focus.ownerId;
  useEffect(() => {
    if (!ownerId) return;
    let on = true;
    supabase.auth.getUser().then(({ data }) => on && setOwner(data.user?.id === ownerId));
    return () => {
      on = false;
    };
  }, [ownerId]);
  async function add(l: Loot) {
    if (!l.id || !d.focus.id) return;
    const id = l.id;
    setAdded((a) => ({ ...a, [id]: "Adding…" }));
    const r = await addToPreBis(supabase, { characterId: d.focus.id, itemId: id, slot: l.slot });
    setAdded((a) => ({ ...a, [id]: r.ok ? "On your Pre-BiS list" : r.message }));
  }
  const list = show === "mine" ? mine : show === "rolled" ? rolled : d.loot ?? [];
  const p = d.prebis;
  return (
    <>
      {!p && d.focus.id ? <section className="wr-prebis"><p>No {LIST_NAME[d.list]} list for {me}.</p><ListToggle server={d.list} refresh /></section> : null}
      {p ? (
        <section className="wr-prebis">
          <h3>{me}&apos;s {LIST_NAME[d.list]} list</h3>
          <ListToggle server={d.list} refresh />
          {p.suggested ? <p>A guide&apos;s list for the spec, since {me} hasn&apos;t saved one.</p> : null}
          <p>
            Wearing {p.worn} of {p.total}.{" "}
            {p.dropped.length ? (
              <b className="wr-gold">Dropped this run: {p.dropped.map((x) => `${x.item}${x.who ? ` (${sameName(x.who, me) ? "got it" : `went to ${x.who}`})` : ""}`).join(", ")}.</b>
            ) : d.loot ? (
              "Nothing on it dropped this run."
            ) : null}{" "}
            <Link href={`/character/${d.focus.id}`} className="wr-link">
              Open the list
            </Link>
          </p>
          {p.here.length ? (
            <>
              <h4>Still to get here</h4>
              <ul className="wr-need">
                {p.here.map((x) => (
                  <li key={x.id}>
                    <Item item={x.item} id={x.id} color={x.color ?? "#fff"} icon={x.icon} />
                    <small>{[x.slot, x.from].filter(Boolean).join(" · ")}</small>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}

      {!d.loot ? (
        <p className="wr-note">Nobody&apos;s tracker addon recorded this run, so there is no loot, gold or rolls for it.</p>
      ) : (
        <>
          <p className="wr-note">
            <Link href={`/collections/${placeSlug(d.place)}${d.focus.id ? `?who=${d.focus.id}` : ""}`} className="wr-link">
              Everything that drops here, in the Collection Log
            </Link>
          </p>
          <div className="wr-bar">
            <Choice
              label="Loot to show"
              value={show}
              onChange={setShow}
              options={[
                ["mine", `${me} got ${mine.length}`],
                ["rolled", `${me} rolled on ${rolled.length}`],
                ["all", `Everything ${d.loot.length}`],
              ]}
            />
          </div>
          {list.length ? (
            <ul className="wr-loot">
              {list.map((l) => (
                <li key={l.key}>
                  <div className="wr-lootrow">
                    <Item item={l.count > 1 ? `${l.item} ×${l.count}` : l.item} id={l.id} color={Q_COLOR[l.q] ?? "#fff"} icon={l.id ? d.itemIcons[l.id] : null} />
                    <span>
                      {l.who ? (
                        <>
                          {l.roll?.winner ? "Won by " : "Looted by "}
                          <b className={sameName(l.who, me) ? "wr-gold" : ""}>{l.who}</b>
                        </>
                      ) : l.roll?.allPassed ? (
                        "Everyone passed"
                      ) : (
                        "Not seen who got it"
                      )}
                      {l.from ? <small> · {l.from}</small> : null}
                    </span>
                  </div>
                  {l.wanted.length ? <p className="wr-wanted">★ On {l.wanted.join(" and ")}&apos;s {LIST_NAME[d.list]} list</p> : null}
                  {l.roll && (l.roll.rows.length || l.roll.unnamed.length) ? (
                    <ul className="wr-rolls" aria-label={`Rolls on ${l.item}`}>
                      {l.roll.rows.map((r) => (
                        <li key={r.name} className={`${sameName(r.name, l.roll!.winner ?? "") ? "won" : ""} ${sameName(r.name, me) ? "me" : ""}`}>
                          {r.name} <span>{PICK[r.pick ?? ""] ?? "?"}</span>
                          {r.roll != null ? <b>{r.roll}</b> : null}
                        </li>
                      ))}
                      {l.roll.unnamed.map((u, i) => (
                        <li key={i} title="Rolled before addon 1.9.28, which didn't record who rolled each number">
                          someone <span>{PICK[u.pick]}</span> <b>{u.n}</b>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {owner && l.id && l.slot && !l.wanted.some((w) => sameName(w, me)) ? (
                    <button type="button" className="wr-text" disabled={!!added[l.id]} onClick={() => add(l)}>
                      {added[l.id] ?? "+ Add to Pre-BiS"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="wr-note">{show === "mine" ? `${me} got nothing the addon saw.` : `${me} didn't roll on anything.`}</p>
          )}
          {d.rewards ? (
            <section className="wr-section">
              <h3>Gold, XP and reputation</h3>
              <dl className="wr-facts">
                <div>
                  <dt>Gold looted</dt>
                  <dd className="wr-gold">{money(d.rewards.money)}</dd>
                </div>
                {d.rewards.xp ? (
                  <div>
                    <dt>XP</dt>
                    <dd>{d.rewards.xp.toLocaleString("en-US")}</dd>
                  </div>
                ) : null}
                {d.rewards.rep.map((r) => (
                  <div key={r.name}>
                    <dt>{r.name}</dt>
                    <dd className={r.n > 0 ? "wr-good" : "wr-bad"}>
                      {r.n > 0 ? "+" : ""}
                      {r.n.toLocaleString("en-US")}
                    </dd>
                  </div>
                ))}
              </dl>
              {d.rewards.runs > 1 ? <p className="wr-note">{me} stayed inside between runs, so the gold, XP and reputation are for all {d.rewards.runs} runs of that visit.</p> : null}
              {d.rewards.quests.length ? <p>Quests: {d.rewards.quests.join(", ")}.</p> : null}
            </section>
          ) : (
            <p className="wr-note">Gold, XP and reputation come from each player&apos;s own addon, and {me}&apos;s didn&apos;t send any for this run.</p>
          )}
        </>
      )}
    </>
  );
}

/* ---------- Group ---------- */

function Group({ d, parses, playerUrl, follow }: { d: Detail; parses: Parses | null; playerUrl: (n: string) => string; follow: Follow }) {
  type Sort = "role" | "dps" | "hps" | "taken" | "deaths" | "interrupts" | "dispels" | "parse";
  const [sort, setSort] = useState<Sort>("role");
  const raid = d.kind === "raids";
  const damage = d.roster.reduce((n, p) => n + p.damage, 0);
  // Mean of a player's parses in this run, in the metric Warcraft Logs ranked them on
  const parseOf = (p: Member) => {
    const l = parses?.group[key(p.name)];
    return l?.length ? l.reduce((n, x) => n + x.percent, 0) / l.length : null;
  };
  const rows = [...d.roster].sort((a, b) => {
    if (sort === "role")
      return (a.role ? ROLE_ORDER[a.role] : 3) - (b.role ? ROLE_ORDER[b.role] : 3) || (a.role === "healer" ? b.healing - a.healing : b.damage - a.damage);
    if (sort === "parse") return (parseOf(b) ?? -1) - (parseOf(a) ?? -1);
    return b[sort] - a[sort];
  });
  const heads: [Sort, string, string][] = [
    ["dps", "DPS", "Damage a second while fighting"],
    ["hps", "HPS", "Healing a second while fighting"],
    ["taken", "Taken", "Damage taken"],
    ["deaths", "Deaths", "Deaths"],
    ["interrupts", "Kicks", "Interrupts"],
    ["dispels", "Dispels", "Dispels"],
    ...(raid ? ([["parse", "Parse", "Average Warcraft Logs percentile over this raid's ranked kills"]] as [Sort, string, string][]) : []),
  ];
  const sum = (k: "deaths" | "interrupts" | "dispels") => d.roster.reduce((n, p) => n + p[k], 0);
  return (
    <>
      <dl className="wr-facts wr-big">
        {(["deaths", "interrupts", "dispels"] as const).map((k) => (
          <div key={k}>
            <dt>Group {k}</dt>
            <dd>{sum(k)}</dd>
          </div>
        ))}
        <div>
          <dt>Group damage</dt>
          <dd>{formatAmount(damage)}</dd>
        </div>
      </dl>
      <div className="wr-scroll">
        <table className="wr-roster">
          <thead>
            <tr>
              <th aria-sort={sort === "role" ? "ascending" : undefined}>
                <button type="button" aria-pressed={sort === "role"} onClick={() => setSort("role")}>
                  Player
                </button>
              </th>
              {heads.map(([k, label, title]) => (
                <th key={k} aria-sort={sort === k ? "descending" : undefined}>
                  <button type="button" title={title} aria-pressed={sort === k} onClick={() => setSort(k)}>
                    {label}
                    {sort === k ? " ↓" : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const url = playerUrl(p.name);
              return (
                <tr key={p.name} className={sameName(p.name, d.focus.name) ? "on" : ""}>
                  <th scope="row">
                    <Link href={url} prefetch={false} scroll={false} onClick={(e) => follow(e, url)} title={`See how ${p.name} did`}>
                      {p.role ? <RoleIcon role={p.role} size={16} /> : <i className="wr-noicon" />}
                      <span>
                        <b style={{ color: colorOf(p.cls) }}>{p.name}</b>
                        <small>
                          {[p.spec, p.cls].filter(Boolean).join(" ") || (p.role ? ROLE_LABEL[p.role] : "Class unknown")} · {pct(p.damage, damage).toFixed(0)}% of damage
                        </small>
                      </span>
                    </Link>
                  </th>
                  <td>{p.dps.toLocaleString("en-US")}</td>
                  <td>{p.hps.toLocaleString("en-US")}</td>
                  <td>{formatAmount(p.taken)}</td>
                  <td>{p.deaths}</td>
                  <td>{p.interrupts}</td>
                  <td>{p.dispels}</td>
                  {raid ? (
                    <td>
                      <Parse n={parseOf(p)} />
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="wr-note">Click a player to see their own bosses, abilities and loot.{raid ? " Parses are Warcraft Logs'; the rest is from the tray app's combat log." : ""}</p>
      <div className="wr-two">
        <section className="wr-section">
          <h3>Deaths</h3>
          {d.deaths.length ? (
            <ol className="wr-log">
              {d.deaths.map((x, i) => (
                <li key={i}>
                  <time>{formatDuration(x.into)}</time>
                  <span>
                    <b className={sameName(x.name, d.focus.name) ? "wr-gold" : ""}>{x.name}</b>
                    {x.spell ? ` to ${x.spell}` : ""}
                    {x.killer && x.killer !== x.spell ? ` (${x.killer})` : ""}
                    {x.boss ? <small> on {x.boss}</small> : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p>Nobody died.</p>
          )}
        </section>
        <section className="wr-section">
          <h3>Interrupts and dispels on bosses</h3>
          {d.kicks.length ? (
            <ul className="wr-log">
              {d.kicks.map((k, i) => (
                <li key={i}>
                  <time>{k.n}×</time>
                  <span>
                    <b className={sameName(k.by, d.focus.name) ? "wr-gold" : ""}>{k.by}</b> {k.kind === "dispel" ? "dispelled" : "interrupted"} {k.spell}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>None on a boss in this run.</p>
          )}
        </section>
      </div>
    </>
  );
}

/* ---------- History ---------- */

function History({ d, parses, runUrl, follow }: { d: Detail; parses: Parses | null; runUrl: (id: string) => string; follow: Follow }) {
  const h = d.history;
  const unit = d.metric.toUpperCase();
  const top = Math.max(1, ...h.visits.map((v) => v.rate));
  const ranked = parses?.bosses.filter((b) => b.ranks.length) ?? [];
  return (
    <>
      <section className="wr-section">
        <h3>
          {d.focus.name}&apos;s records in {d.place}
        </h3>
        <dl className="wr-facts wr-big">
          <div>
            <dt>Best {unit} (tracker)</dt>
            <dd>{h.best ? <MarkLink m={h.best} text={h.best.value.toLocaleString("en-US")} runUrl={runUrl} follow={follow} /> : "–"}</dd>
          </div>
          <div>
            <dt>Fastest clear</dt>
            <dd>{h.fastest ? <MarkLink m={h.fastest} text={formatDuration(h.fastest.value)} runUrl={runUrl} follow={follow} /> : "None yet"}</dd>
          </div>
          <div>
            <dt>Runs</dt>
            <dd>{h.runs}</dd>
          </div>
          <div>
            <dt>Bosses killed</dt>
            <dd>{h.bossKills}</dd>
          </div>
          <div>
            <dt>Wipes</dt>
            <dd>{h.bossWipes}</dd>
          </div>
        </dl>
      </section>
      <div className="wr-table wr-visits">
        <div className="wr-tr wr-th">
          <span>Run</span>
          <span>{unit}</span>
          <span>Bosses</span>
          <span>Wipes</span>
          <span>Deaths</span>
          <span>Time</span>
        </div>
        {h.visits.map((v, i) => {
          const url = runUrl(v.id);
          // Updates between this run and the older one under it
          const older = h.visits[i + 1];
          return (
            <Fragment key={v.id}>
            <Link href={url} prefetch={false} scroll={false} className="wr-tr" aria-current={v.id === d.id ? "true" : undefined} onClick={(e) => follow(e, url)}>
              <span>
                <LocalTime key={v.start} iso={v.start} opts={{ ...DAY, hour: "numeric", minute: "2-digit" }} />
                {v.id === d.id ? <em>this run</em> : null}
              </span>
              <span className="wr-meter">
                <i style={{ width: `${pct(v.rate, top)}%` }} />
                <b>{v.rate.toLocaleString("en-US")}</b>
              </span>
              <span className={v.status === "full" ? "wr-good" : ""}>
                {v.killed}
                {v.total ? `/${v.total}` : ""}
              </span>
              <span>{v.wipes}</span>
              <span>{v.deaths}</span>
              <span>{formatDuration(v.duration)}</span>
            </Link>
            {older ? <Updates list={between(d.updates, older.start, v.start)} d={d} /> : null}
            </Fragment>
          );
        })}
      </div>
      <p className="wr-note">
        Runs here as {d.metric === "hps" ? "a healer" : "damage or tank"}, newest first{h.runs > h.visits.length ? `, the last ${h.visits.length} of ${h.runs}` : ""}. Deaths are {d.focus.name}&apos;s own.{d.updates.length ? ` ◆ marks game updates that changed ${[d.focus.cls, d.place].filter(Boolean).join(" or ")}, by Blizzard's US dates.` : ""}
      </p>

      {d.bosses.some((b) => b.best || b.killed) ? (
        <section className="wr-section">
          <h3>Boss by boss</h3>
          <div className="wr-table wr-pbs">
            <div className="wr-tr wr-th">
              <span>Boss</span>
              <span>This run</span>
              <span>Earlier best</span>
              <span>Last time</span>
              <span>Fastest kill</span>
            </div>
            {d.bosses.map((b) => {
              const a = b.attempts.find((x) => x.index === b.shown);
              return (
                <Fragment key={`${b.id}-${b.name}`}>
                  <div className="wr-tr">
                    <span>{b.name}</span>
                    <span>{b.killed && a?.rate != null ? a.rate.toLocaleString("en-US") : <span className="wr-bad">not killed</span>}</span>
                    <span>{b.best ? b.best.value.toLocaleString("en-US") : "–"}</span>
                    <span>{b.last ? b.last.value.toLocaleString("en-US") : "–"}</span>
                    <span>{b.fastest ? formatDuration(b.fastest.value) : "–"}</span>
                  </div>
                </Fragment>
              );
            })}
          </div>
          <p>{unit} on kills, from the tray app&apos;s combat log. The last three columns are from before this run.</p>
        </section>
      ) : null}

      {ranked.length ? (
        <section className="wr-section">
          <h3>Personal bests on Warcraft Logs</h3>
          <div className="wr-table wr-pbs">
            <div className="wr-tr wr-th">
              <span>Boss</span>
              <span>Best</span>
              <span>Median</span>
              <span>Kills</span>
              <span>Fight</span>
            </div>
            {ranked.map((b) => {
              const best = b.ranks.reduce((x, y) => (y.percent > x.percent ? y : x));
              return (
                <div key={b.id} className="wr-tr">
                  <span>{b.name}</span>
                  <span>
                    <Parse n={b.best} />
                  </span>
                  <span>
                    <Parse n={b.median} />
                  </span>
                  <span>{b.kills}</span>
                  <span>{best.url ? <Out href={best.url}>Best kill</Out> : "–"}</span>
                </div>
              );
            })}
          </div>
          <p>Percentiles are from the day of each kill. Open a boss on the Bosses tab for every ranked kill.</p>
        </section>
      ) : null}
    </>
  );
}
