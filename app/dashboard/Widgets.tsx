"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { hiddenCharacterIds, notHidden } from "../../lib/accountPrivacy";
import type { AchievementTier } from "../../lib/achievements";
import { useActivityItems } from "../../lib/activityItems";
import { condenseBattlegrounds } from "../../lib/condenseBattlegrounds";
import type { GoldLight } from "../../lib/goldWallet";
import type { Person } from "../../lib/goalTypes";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { supabase } from "../../lib/supabase";
import ActivityAchievementIcon from "../ActivityAchievementIcon";
import ActivityText, { ItemTooltips } from "../ActivityText";
import Reactions from "../Reactions";
import GameIcon from "../GameIcon";
import { PlayerName } from "../Look";
import LocalTime from "../LocalTime";
import NextList, { type NextListItem } from "../NextList";
import { ago, ItemLink, Money } from "../auction/ui";
import type { DashboardData, DashboardRun } from "./types";
import SourceMark from "../SourceMark";

export function Card({ title, link, children }: { title: string; link?: { href: string; text: string }; children: ReactNode }) {
  return (
    <section className="h-full min-w-0 rounded-lg border border-neutral-700 bg-neutral-900/85 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {link && <Link href={link.href} className="shrink-0 text-sm text-amber-300 hover:underline">{link.text}</Link>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
const Quiet = ({ children }: { children: ReactNode }) => <p className="text-sm text-gray-400">{children}</p>;
const Waiting = () => <div className="h-32 animate-pulse rounded bg-neutral-800/60" aria-label="Loading" />;

/* ---------- Goals ---------- */

export function Goals({ gold, todos, name }: { gold: GoldLight | null; todos: NextListItem[]; name: string }) {
  const saving = (gold?.settings.goals ?? []).filter((g) => !g.done).slice(0, 3);
  return (
    <Card title="Current goals" link={{ href: "/goals", text: "Gold Goals" }}>
      {saving.length > 0 && (
        <ul className="mb-4 flex flex-col gap-2 text-sm">
          {saving.map((g) => (
            <li key={g.id}>
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{g.name}</span>
                <span className="shrink-0 text-gray-300">
                  <Money c={g.aside} />{g.target ? <> of <Money c={g.target} /></> : " put by"}
                </span>
              </div>
              {g.target > 0 && (
                <div className="mt-1 h-1.5 overflow-hidden rounded bg-neutral-800">
                  <div className="h-full bg-amber-500" style={{ width: `${Math.min(100, (100 * g.aside) / g.target)}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <NextList todos={todos} limit={saving.length ? 4 : 6} empty={`${name} is all caught up.`} />
    </Card>
  );
}

/* ---------- Friends and achievements ---------- */

type Post = {
  id: string;
  kind: string;
  message: string;
  created_at: string;
  achievement_kind: string | null;
  achievement_tier: AchievementTier | null;
  user_id: string;
  character_id: string | null;
  characters: { class: string } | null;
};
const POST = "id, kind, message:label, created_at, achievement_kind, achievement_tier, user_id, character_id, characters(class)";

function timeAgo(iso: string) {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

function Posts({ posts, names }: { posts: Post[]; names?: Map<string, string> }) {
  const items = useActivityItems(posts.map((p) => ({ kind: p.kind, text: p.message })));
  return (
    <>
      <ItemTooltips />
      <ul className="flex flex-col gap-3">
        {posts.map((p) => (
          <li key={p.id} className="flex items-start gap-3 text-sm">
            {p.achievement_kind ? (
              <ActivityAchievementIcon kind={p.achievement_kind} tier={p.achievement_tier} label={p.message} size={26} />
            ) : p.characters ? (
              <GameIcon src={characterAvatarUrl(p.character_id)} name={classIcon(p.characters.class)} label={p.characters.class} size={26} round />
            ) : (
              <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border border-neutral-700 text-amber-200" aria-hidden="true">★</span>
            )}
            <span className="min-w-0 flex-1">
              {!p.character_id && names?.get(p.user_id) ? <b className="text-amber-200"><PlayerName id={p.user_id} name={names.get(p.user_id)!} />: </b> : null}
              <ActivityText kind={p.kind} text={p.message} items={items} />
              <Reactions post={p.id} kind={p.kind} owner={p.user_id} />
            </span>
            <span className="shrink-0 text-xs text-gray-400">{timeAgo(p.created_at)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Friends({ userId }: { userId: string }) {
  const [got, setGot] = useState<{ posts: Post[]; names: Map<string, string> } | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ data: people, error: e1 }, hidden] = await Promise.all([supabase.from("profiles").select("id, display_name, show_activity"), hiddenCharacterIds(supabase)]);
      const out = [userId, ...(people ?? []).filter((p) => p.show_activity === false).map((p) => p.id)];
      let q = supabase.from("activity_log").select(POST).not("kind", "in", "(profile_updated)").not("user_id", "in", `(${out.join(",")})`).order("created_at", { ascending: false }).limit(40);
      if (hidden.length) q = q.or(notHidden(hidden));
      const { data, error: e2 } = await q;
      if (e1 || e2) throw e1 ?? e2;
      if (alive) setGot({ posts: condenseBattlegrounds((data ?? []) as unknown as Post[]).slice(0, 6), names: new Map((people ?? []).map((p) => [p.id, p.display_name ?? "Unknown"])) });
    })().catch(() => alive && setGot("failed"));
    return () => {
      alive = false;
    };
  }, [userId]);
  return (
    <Card title="Friends" link={{ href: "/friends", text: "Everyone" }}>
      {got === null ? <Waiting /> : got === "failed" ? <Quiet>Couldn&apos;t load what your friends have been up to.</Quiet> : got.posts.length ? <Posts {...got} /> : <Quiet>Nothing from your friends yet.</Quiet>}
    </Card>
  );
}

export function Achievements({ userId }: { userId: string }) {
  const [posts, setPosts] = useState<Post[] | "failed" | null>(null);
  useEffect(() => {
    let alive = true;
    supabase
      .from("activity_log")
      .select(POST)
      .eq("user_id", userId)
      .in("kind", ["achievement_earned", "account_achievement_earned", "legacy_completed"])
      .order("created_at", { ascending: false })
      .limit(6)
      .then(({ data, error }) => alive && setPosts(error ? "failed" : ((data ?? []) as unknown as Post[])));
    return () => {
      alive = false;
    };
  }, [userId]);
  return (
    <Card title="Recent achievements" link={{ href: `/account/${userId}/achievements`, text: "All of them" }}>
      {posts === null ? <Waiting /> : posts === "failed" ? <Quiet>Couldn&apos;t load your achievements.</Quiet> : posts.length ? <Posts posts={posts} /> : <Quiet>None yet. They show here as you earn them.</Quiet>}
    </Card>
  );
}

/* ---------- Runs ---------- */

const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" };
const long = (s: number) => {
  const m = Math.max(1, Math.round(s / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
const how = (r: DashboardRun) => (r.total ? `${r.killed}/${r.total} bosses` : `${r.killed} ${r.killed === 1 ? "boss" : "bosses"}`);
const TONE: Record<DashboardRun["status"], string> = { full: "text-green-300", partial: "text-amber-300", wipe: "text-red-300", kills: "text-gray-300", none: "text-gray-400" };

export function Runs({ data, failed, who, name }: { data: DashboardData | null; failed: boolean; who: string; name: string }) {
  const runs = data?.runs;
  return (
    <Card title="Recent runs" link={{ href: `/character/${who}/runs`, text: "All runs" }}>
      {!data && !failed ? (
        <Waiting />
      ) : !runs ? (
        <Quiet>Couldn&apos;t load your runs.</Quiet>
      ) : !runs.length ? (
        <Quiet>{name} has no recorded runs yet.</Quiet>
      ) : (
        <ul className="-my-1 divide-y divide-neutral-800">
          {runs.map((r) => (
            <li key={r.id}>
              <Link href={`/runs?run=${r.id}`} className="flex items-baseline justify-between gap-3 py-2 text-sm hover:text-amber-200">
                <span className="min-w-0">
                  <b>{r.place}</b>
                  <span className="block text-xs text-gray-400"><LocalTime iso={r.start} opts={WHEN} /> · {long(r.duration)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={TONE[r.status]}>{how(r)}</span>
                  {r.wipes > 0 && <span className="block text-xs text-gray-400">{r.wipes} {r.wipes === 1 ? "wipe" : "wipes"}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- Market ---------- */

export function MarketTips({ data, failed, person, name }: { data: DashboardData | null; failed: boolean; person: Person | null; name: string }) {
  const m = data?.market;
  const rows = useMemo(() => {
    if (!m) return [];
    return [
      ...m.vendor.map((d) => ({ ...d, how: `Buy ${d.qty.toLocaleString("en-US")} and sell to a vendor`, k: d.old ? ("old" as const) : null })),
      ...(person?.crafts ?? []).slice(0, 2).map((c) => ({ item: { id: c.itemId, name: c.name, color: c.color, icon: c.icon }, qty: 1, cost: c.cost, profit: c.profit, how: `Craft with ${c.prof}`, k: "estimate" as const })),
      ...m.flips.map((d) => ({ ...d, how: `Buy ${d.qty.toLocaleString("en-US")} and resell`, k: "estimate" as const })),
    ].slice(0, 5);
  }, [m, person]);
  return (
    <Card title="Market opportunities" link={{ href: "/auction/deals", text: "All deals" }}>
      {!data && !failed ? (
        <Waiting />
      ) : !m ? (
        <Quiet>There are no auction prices right now.</Quiet>
      ) : !rows.length ? (
        <Quiet>Nothing worth buying with {name}&apos;s gold right now.</Quiet>
      ) : (
        <ul className="-my-1 divide-y divide-neutral-800">
          {rows.map((r) => (
            <li key={`${r.how}${r.item.id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <ItemLink row={r.item} size={24} />
                <span className="block text-xs text-gray-400">{r.how} · costs <Money c={r.cost} /></span>
              </span>
              <span className="shrink-0 text-right font-semibold text-emerald-300"><Money c={r.profit} sign />{r.k && <span className="block"><SourceMark k={r.k} about={r.k === "old" ? "The vendor price may have changed, so check it in game first" : undefined} /></span>}</span>
            </li>
          ))}
        </ul>
      )}
      {m && <p className="mt-3 text-xs text-gray-400">Prices from {ago(m.snapT)}. Check in game before you buy.</p>}
    </Card>
  );
}
