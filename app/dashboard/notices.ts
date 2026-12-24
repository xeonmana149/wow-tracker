"use client";

import { useSyncExternalStore } from "react";
import { copperToParts } from "../../lib/money";
import { standings } from "../../lib/runVotes";
import { farmSecs } from "../../lib/farming";
import { supabase } from "../../lib/supabase";
import { LATEST_VERSIONS } from "../../lib/versions";
import { loadAlerts } from "../auction/alerts/useAlerts";
import { loadUnsaved } from "../farming/api";
import { time } from "../farming/Unsaved";
import { callVotes } from "../planner/useVotes";
import { callRaids, when } from "../raids/api";
import { callRequests } from "../requests/api";
import { forgetSocial, loadSocial } from "../social";

// Everything waiting on the visitor, in one list (2026-12-24): it used to be
// a banner each on the dashboard. Shown there and in the Activity panel on
// every page. The id says what it's about, so one that was cleared comes
// back when something about it changes.
export type Notice = { id: string; text: string; href: string; link: string };

const FRESH = 2 * 60_000;
const CLEARED = "wft-notices-cleared";
const NONE: Notice[] = [];
let all: Notice[] = NONE;
let shown: Notice[] = NONE;
let cleared: string[] | null = null;
let last: { user: string; at: number } | null = null;
const watchers = new Set<() => void>();

function readCleared(): string[] {
  if (cleared) return cleared;
  try {
    const l = JSON.parse(localStorage.getItem(CLEARED) ?? "[]");
    cleared = Array.isArray(l) ? l.filter((x) => typeof x === "string") : [];
  } catch {
    cleared = [];
  }
  return cleared;
}
function show() {
  const gone = new Set(readCleared());
  shown = all.filter((n) => !gone.has(n.id));
  for (const w of watchers) w();
}

const money = (c: number) => {
  const { gold, silver } = copperToParts(Math.round(c));
  return gold ? `${gold.toLocaleString("en-US")}g ${silver}s` : `${silver}s`;
};

async function gather(user: string): Promise<Notice[]> {
  const [requests, alerts, votes, raids, trips, profile, social] = await Promise.all([
    callRequests(),
    loadAlerts(),
    callVotes(),
    callRaids("GET", undefined, true),
    loadUnsaved(),
    supabase.from("profiles").select("addon_version").eq("id", user).single(),
    loadSocial(),
  ]);
  const out: Notice[] = [];
  if (raids.ok) {
    const { me, plans } = raids.data;
    for (const p of plans) {
      const mine = p.answers.find((x) => x.user === me);
      if (p.at * 1000 <= Date.now() || mine?.at === p.at) continue;
      out.push({ id: `raid|${p.place}|${p.at}`, text: `${p.place} is planned for ${when(p.at)}. ${mine ? "The time has changed, so answer again." : "Say if you're coming."}`, href: "/raids", link: "Answer" });
    }
  }
  if (social.ok) {
    for (const c of social.data.challenges)
      out.push({ id: `rival|${c.id}`, text: `${c.name} dares you to ${c.text} by ${new Date(c.end * 1000).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}.`, href: "/competitions#rivalries", link: "Look" });
    if (social.data.awards) out.push({ id: `awards|${social.data.awards}`, text: "Last week's player awards are open. Pick the MVP, the luckiest and the funniest death.", href: "/recap#awards", link: "Vote" });
    const seen = social.data.toMe;
    if (seen) out.push({ id: `react|${seen.last}`, text: `${seen.names.length > 1 ? `${seen.names.slice(0, -1).join(", ")} and ${seen.names[seen.names.length - 1]}` : seen.names[0]} reacted to your activity.`, href: `/account/${user}/activity`, link: "Activity" });
  }
  if (requests.ok) {
    const w = requests.data.requests.filter((r) => r.waiting);
    if (w.length) out.push({ id: `requests|${w.map((r) => r.id).sort().join()}`, text: `${w.length === 1 ? "A crafting request is" : `${w.length} crafting requests are`} waiting on you.`, href: "/requests", link: "Open" });
  }
  if (votes.ok && votes.data.canVote && !votes.data.votes.some((v) => v.user === votes.data.me)) {
    const top = standings(votes.data)[0];
    if (top) out.push({ id: `votes|${votes.data.night}`, text: `Your friends are voting on tonight's run. ${top.place} is up.`, href: "/planner", link: "Vote" });
  }
  if (trips.ok)
    for (const o of trips.data.open)
      out.push({ id: `trip|${o.who}|${o.t}`, text: `${o.who} has a farming session that isn't saved: ${time(farmSecs(o))}${o.zone ? ` in ${o.zone}` : ""}, about ${money(o.v)}. Press Save trip in game to keep it.`, href: "/farming", link: "Farming" });
  if (alerts.ok) {
    const names = [...new Set(alerts.data.alerts.filter((a) => a.state?.hit).map((a) => a.look.name))].sort();
    if (names.length) out.push({ id: `alerts|${names.join()}`, text: `${names.length === 1 ? "Price alert" : "Price alerts"}: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}.`, href: "/auction/alerts", link: "See prices" });
  }
  const have = profile.data?.addon_version as string | null | undefined;
  if (have && have !== LATEST_VERSIONS.addon)
    out.push({ id: `addon|${LATEST_VERSIONS.addon}`, text: `Tracker addon ${LATEST_VERSIONS.addon} is out and you have ${have}. The desktop app updates it by itself; then type /reload in game.`, href: "/download", link: "Downloads" });
  return out;
}

// Call with who's signed in, or null. Asks again at most every two minutes.
export async function loadNotices(user: string | null) {
  if (!user) {
    forgetSocial();
    last = null;
    all = NONE;
    show();
    return;
  }
  if (last?.user === user && Date.now() - last.at < FRESH) return;
  const mine = (last = { user, at: Date.now() });
  const got = await gather(user).catch(() => null);
  if (last !== mine) return;
  if (!got) {
    last = null;
    return;
  }
  all = got;
  show();
}

export function clearNotice(id: string) {
  cleared = [...readCleared().filter((x) => x !== id), id].slice(-60);
  try {
    localStorage.setItem(CLEARED, JSON.stringify(cleared));
  } catch {
    // private window: stays cleared until the page is reloaded
  }
  show();
}

const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
export const useNotices = () => useSyncExternalStore(watch, () => shown, () => NONE);
