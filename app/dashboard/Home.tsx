"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { AccountAchievementKind } from "../../lib/accountAchievements";
import { loadBadgeIconOverrides, type BadgeIconOverrides } from "../../lib/badgeIconOverrides";
import type { GoldLight } from "../../lib/goldWallet";
import type { Person } from "../../lib/goalTypes";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import { GearScoreText } from "../Look";
import { LEGACY_CAP } from "../../lib/legacy";
import { MAX_LEVEL, missingProfessions, whatsNext } from "../../lib/progress";
import { supabase } from "../../lib/supabase";
import { readWho, rememberWho } from "../../lib/whoCookie";
import AccountSyncSetup from "../AccountSyncSetup";
import type { AchievementKind, CardCharacter, GoldTier } from "../CharacterCard";
import CharacterRender from "../character/[id]/CharacterRender";
import CharacterRow, { CLASS_COLORS } from "../CharacterRow";
import GameIcon from "../GameIcon";
import type { NextListItem } from "../NextList";
import Tonight from "../Tonight";
import { Money } from "../auction/ui";
import { loadGoldLight } from "../goals/api";
import OpenCompact from "../compact/OpenCompact";
import Account from "./Account";
import { hide, move, reset, useLayout, WIDGETS, type WidgetId } from "./layoutStore";
import NoticeList from "./NoticeList";
import { LIST_NAME } from "../../lib/bisSlots";
import ListToggle, { useListKind } from "../ListToggle";
import { loadPlanner } from "./plannerData";
import type { DashboardData, DashboardParse } from "./types";
import PinnedSets from "./PinnedSets";
import { Achievements, Card, Friends, Goals, MarketTips, Runs } from "./Widgets";

type Mine = { characters: CardCharacter[]; legacy: number; synced: boolean; badges: AccountAchievementKind[]; icons: BadgeIconOverrides };

async function loadMine(userId: string): Promise<Mine> {
  // None of these need each other's answers, so they go together
  const [chars, achievements, profile, badges, icons] = await Promise.all([
    supabase
      .from("characters")
      .select("*, character_professions(profession, skill, recipes), character_talents(slot, tree, rank), character_legacy(rank), character_wishlist(item_name, priority, obtained), equipped_gear(slot, item_id, items(required_level, required_level_scanned))")
      .eq("user_id", userId)
      .order("level", { ascending: false }),
    supabase.from("achievements").select("kind, tier, character_id"),
    supabase.from("profiles").select("legacy_points, addon_version, tray_version").eq("id", userId).single(),
    supabase.from("account_achievements").select("kind").eq("user_id", userId),
    loadBadgeIconOverrides(supabase),
  ]);
  if (chars.error) throw new Error(chars.error.message);
  type Earned = { kind: AchievementKind | "gold" | "epic_gear"; tier: GoldTier | null; character_id: string };
  const earned = new Map<string, { kind: Earned["kind"]; tier?: GoldTier | null }[]>();
  for (const a of (achievements.data ?? []) as Earned[]) earned.set(a.character_id, [...(earned.get(a.character_id) ?? []), { kind: a.kind, tier: a.tier }]);
  return {
    characters: (chars.data ?? []).map((c) => ({ ...c, achievements: earned.get(c.id) ?? [] })) as CardCharacter[],
    legacy: Math.min(LEGACY_CAP, profile.data?.legacy_points ?? 0),
    synced: !!(profile.data?.addon_version || profile.data?.tray_version),
    badges: (badges.data ?? []).map((r) => r.kind as AccountAchievementKind),
    icons,
  };
}

// The signed-in dashboard (redesigned 2026-12-24): one character's state
// along the top, then widgets that can be moved or hidden, then the account
// details that rarely change, folded away.
export default function Home({ userId }: { userId: string }) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState("");
  const [gold, setGold] = useState<GoldLight | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [who, setWho] = useState<string | null>(readWho);
  const [editing, setEditing] = useState(false);
  const [syncOpen, setSyncOpen] = useState(0);
  const layout = useLayout();
  const kind = useListKind();
  useEffect(() => {
    let alive = true;
    loadPlanner(kind).then((d) => alive && setPeople(d.people), () => {});
    return () => { alive = false; };
  }, [kind]);

  useEffect(() => {
    let alive = true;
    loadMine(userId).then((m) => alive && setMine(m), (e) => alive && setError(String(e.message ?? e)));
    loadGoldLight().then((a) => alive && a.ok && setGold(a.data));
    return () => {
      alive = false;
    };
  }, [userId]);

  if (error) return <p className="text-red-400">Your characters couldn&apos;t load: {error}</p>;
  if (!mine) return <div className="h-64 animate-pulse rounded-lg border border-neutral-700 bg-neutral-900/60" aria-label="Loading your dashboard" />;

  const { characters } = mine;
  // The one you picked, else your main, else the highest level
  const c = characters.find((x) => x.id === who) ?? characters.find((x) => x.character_type === "Main") ?? characters[0];
  const pick = (id: string) => {
    rememberWho(id);
    setWho(id);
  };
  const sync = (
    <button type="button" onClick={() => setSyncOpen((n) => n + 1)} className="tab-btn">
      {mine.synced ? "Sync settings" : "Set up syncing"}
    </button>
  );
  if (!c)
    return (
      <>
        <NoticeList />
        <Card title="No characters yet">
          <p className="text-gray-300">Create one yourself, or set up syncing and let the game send them.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/create" className="tab-btn tab-btn-active">Create a character</Link>
            {sync}
          </div>
        </Card>
        <AccountSyncSetup openSignal={syncOpen} />
      </>
    );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-3xl font-bold">Dashboard</h1>
        <ListToggle />
        {sync}
        <OpenCompact />
        <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)} className={`tab-btn ${editing ? "tab-btn-active" : ""}`}>
          {editing ? "Done" : "Customise"}
        </button>
      </div>
      <AccountSyncSetup openSignal={syncOpen} />
      <NoticeList className="mt-4" />
      <ForCharacter
        key={c.id}
        c={c}
        person={people.find((p) => p.id === c.id) ?? null}
        mine={mine}
        userId={userId}
        gold={gold}
        pick={pick}
        editing={editing}
        order={layout.order.filter((id) => !layout.hidden.includes(id))}
      />
      {editing && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {layout.hidden.length > 0 && <span className="text-gray-300">Hidden:</span>}
          {layout.hidden.map((id) => (
            <button key={id} type="button" className="tab-btn" onClick={() => hide(id, false)}>
              Show {WIDGETS.find((w) => w.id === id)!.name}
            </button>
          ))}
          <button type="button" className="text-amber-300 hover:underline" onClick={reset}>Back to the original layout</button>
        </div>
      )}
      <Account
        userId={userId}
        characters={characters}
        legacy={mine.legacy}
        onLegacy={(legacy) => setMine({ ...mine, legacy })}
        badges={mine.badges}
        iconOverrides={mine.icons}
      />
    </>
  );
}

// Everything about the character that's picked; a new one starts it afresh
function ForCharacter({ c, person, mine, userId, gold, pick, editing, order }: {
  c: CardCharacter; person: Person | null; mine: Mine; userId: string; gold: GoldLight | null; pick: (id: string) => void; editing: boolean; order: WidgetId[];
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [parse, setParse] = useState<DashboardParse | null>(null);
  useEffect(() => {
    let alive = true;
    const get = (q: string) => fetch(`/api/dashboard?who=${c.id}${q}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    get("").then((d) => alive && setData(d), () => alive && setFailed(true));
    get("&part=parse").then(
      (p) => alive && setParse(p),
      () => alive && setParse({ state: "unavailable", metric: "dps", best: null, color: "", bosses: 0, weakest: [] })
    );
    return () => {
      alive = false;
    };
  }, [c.id]);

  const { characters } = mine;
  const missing = missingProfessions(characters);
  const todos: NextListItem[] = [
    ...whatsNext(c, mine.legacy),
    ...(missing.length ? [{ kind: "profession" as const, text: `No ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? ` and ${missing.length - 4} more` : ""} on your account` }] : []),
  ].map((t) => ({ ...t, character: null }));

  const body: Record<WidgetId, ReactNode> = {
    tonight: c.level >= MAX_LEVEL ? <Tonight characterId={c.id} market={data?.market ?? null} parse={parse} /> : null,
    goals: <Goals gold={gold} todos={todos} name={c.name} />,
    sets: <PinnedSets characterId={c.id} name={c.name} />,
    friends: <Friends userId={userId} />,
    runs: <Runs data={data} failed={failed} who={c.id} name={c.name} />,
    market: <MarketTips data={data} failed={failed} person={person} name={c.name} />,
    achievements: <Achievements userId={userId} />,
    characters: <Characters list={characters} />,
  };
  const shown = order.filter((id) => body[id] || editing);
  // Two narrow ones share a row; one left without a partner takes it all
  const full = new Set<WidgetId>();
  let alone: WidgetId | null = null;
  for (const id of shown) {
    if (WIDGETS.find((w) => w.id === id)!.wide) {
      full.add(id);
      if (alone) full.add(alone);
      alone = null;
    } else alone = alone ? null : id;
  }
  if (alone) full.add(alone);

  return (
    <>
      <Top c={c} characters={characters} person={person} gold={gold} parse={parse} picture={data?.picture ?? null} pick={pick} />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {shown.map((id, i) => {
          const w = WIDGETS.find((x) => x.id === id)!;
          return (
            <div key={id} className={`flex min-w-0 flex-col ${full.has(id) ? "lg:col-span-2" : ""}`}>
              {editing && (
                <div className="mb-1 flex items-center gap-1 text-sm">
                  <b className="mr-auto text-amber-200">{w.name}</b>
                  <button type="button" className="tab-btn" disabled={i === 0} onClick={() => move(id, -1)} aria-label={`Move ${w.name} up`}>↑</button>
                  <button type="button" className="tab-btn" disabled={i === shown.length - 1} onClick={() => move(id, 1)} aria-label={`Move ${w.name} down`}>↓</button>
                  <button type="button" className="tab-btn" onClick={() => hide(id, true)} aria-label={`Hide ${w.name}`}>Hide</button>
                </div>
              )}
              <div className="min-h-0 flex-1">{body[id] ?? <p className="text-sm text-gray-400">Shows once {c.name} is level {MAX_LEVEL}.</p>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}

const Tile = ({ label, href, children, note, className = "" }: { label: string; href: string; children: ReactNode; note: ReactNode; className?: string }) => (
  <div className={`min-w-0 rounded-lg border border-neutral-700 bg-neutral-900/85 p-4 ${className}`}>
    <Link href={href} className="text-sm text-gray-300 hover:underline">{label}</Link>
    <div className="mt-1 text-2xl font-bold leading-tight">{children}</div>
    <div className="mt-1 text-sm text-gray-400">{note}</div>
  </div>
);

function Top({ c, characters, person, gold, parse, picture, pick }: {
  c: CardCharacter; characters: CardCharacter[]; person: Person | null; gold: GoldLight | null; parse: DashboardParse | null; picture: DashboardData["picture"]; pick: (id: string) => void;
}) {
  const total = characters.reduce((n, x) => n + (x.money_copper ?? 0), 0);
  const planned = !!gold && (gold.settings.floor > 0 || gold.settings.goals.some((g) => !g.done));
  const capped = c.level >= MAX_LEVEL;
  const xp = c.xp && c.xp_max ? Math.min(100, Math.round((100 * c.xp) / c.xp_max)) : null;
  const kind = useListKind();
  const list = person?.from ? person : null;
  return (
    <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-[1.7fr_1fr_1fr_1fr]">
      <section className="relative col-span-2 min-h-44 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900/85 p-4 xl:col-span-1">
        <div className="relative z-10 max-w-[62%]">
          <Link href={`/character/${c.id}`} className="text-2xl font-bold hover:underline" style={{ color: CLASS_COLORS[c.class] }}>{c.name}</Link>
          <p className="mt-1 text-sm text-gray-300">Level {c.level} {[c.main_spec, c.class].filter(Boolean).join(" ")}<GearScoreText id={c.id} before=" · " /></p>
          {characters.length > 1 && (
            <label className="mt-4 block text-sm text-gray-400">
              Playing
              <select value={c.id} onChange={(e) => pick(e.target.value)} className="mt-1 block w-full max-w-56 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100">
                {characters.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.level})</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="absolute bottom-0 right-2 top-2 grid w-[38%] place-items-center">
          {picture ? (
            <CharacterRender href={picture.href} box={picture.box} name={c.name} align="xMidYMax" className="h-full w-full" />
          ) : (
            <GameIcon src={characterAvatarUrl(c.id)} name={classIcon(c.class)} label={c.class} size={88} round />
          )}
        </div>
      </section>

      <Tile className="col-span-2 xl:col-span-1" label={planned ? "Gold free to spend" : "Gold on all characters"} href="/goals" note={planned ? <><Money c={total} /> in all</> : <><Money c={c.money_copper ?? 0} /> on {c.name}</>}>
        <Money c={planned ? gold!.wallet.free : total} />
      </Tile>

      {capped ? (
        <Tile label={LIST_NAME[kind]} href={`/character/${c.id}#goals`} note={list ? `${list.goals.length} still to get${list.from === "set" ? ", from a guide" : ""}` : "Pick a list to track it"}>
          {list ? `${list.worn} of ${list.total}` : "No list"}
        </Tile>
      ) : (
        <Tile label="Level" href={`/character/${c.id}`} note={xp === null ? "No XP synced yet" : `${xp}% to level ${c.level + 1}`}>{c.level} of {MAX_LEVEL}</Tile>
      )}

      <Tile
        label="Average best parse"
        href={`/character/${c.id}/runs?tab=raids${parse ? `&metric=${parse.metric}` : ""}`}
        note={!parse ? "Asking Warcraft Logs" : parse.state === "ok" ? `${parse.metric === "hps" ? "Healing" : "Damage"} on ${parse.bosses} raid ${parse.bosses === 1 ? "boss" : "bosses"}` : parse.state === "none" ? "No ranked raid kills yet" : "Warcraft Logs isn't answering"}
      >
        {parse?.best != null ? <span style={{ color: parse.color }}>{parse.best.toFixed(1)}</span> : <span className="text-gray-400">{!parse ? "…" : parse.state === "none" ? "None" : "Unknown"}</span>}
      </Tile>
    </div>
  );
}

function Characters({ list }: { list: CardCharacter[] }) {
  const rank = (c: CardCharacter) => (c.character_type === "Main" ? 0 : c.character_type === "Alt" ? 1 : 2);
  return (
    <Card title="My characters" link={{ href: "/create", text: "Create a character" }}>
      <div className="grid grid-cols-1 gap-2">
        {[...list].sort((a, b) => rank(a) - rank(b)).map((c) => <CharacterRow key={c.id} c={c} />)}
      </div>
    </Card>
  );
}
