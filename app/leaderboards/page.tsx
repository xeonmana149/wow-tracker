"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { classIcon, characterAvatarUrl } from "../../lib/icons";
import { RANK_ICON_SRC, TIER_MEDAL_SRC } from "../../lib/badgeFrames";
import { TIERED_LOCAL_ICONS } from "../../lib/achievementBadges";
import TierFramedIcon from "../TierFramedIcon";
import BadgePlaceholder from "../BadgePlaceholder";
import { parseColor } from "../../lib/parseColors";
import GameIcon from "../GameIcon";
import { TitleLine } from "../TitledName";
import { shownTitle } from "../../lib/titles";
import {
  TIERED_ACHIEVEMENT_KINDS,
  tierLabel,
  computeCounter,
  TIER_POINTS,
  TIER_RANK,
  TIER_BY_RANK,
  tierThresholds,
  type AchievementTier,
  type TieredAchievementKind,
} from "../../lib/achievements";

// Leaderboards, one table (2026-12-03 redesign, "by default all mains to be
// compared all the time and you just change what you are comparing"):
//   - rows: who's in it - every main (default), mains plus picked alts, all
//     characters, or accounts
//   - columns: what's compared - a default set, plus anything picked from
//     one search: any badge, statistic, Legacy Challenge or boss parse
//   - click a column to rank by it; 1st-3rd get the medal art
// The choice lives in the URL (?who=&cols=&sort=&picks=), so a link shows a
// friend the same table, and the columns are remembered per browser.
// Replaced the Overall/Compare/Achievements/Statistics modes; the old page
// (with the unfinished Compare work) is in output/leaderboards-backup-2026-12-03.

type Character = {
  id: string;
  name: string;
  level: number;
  class: string;
  character_type: string;
  user_id: string;
  time_played_hours: number | null;
  money_copper: number | null;
  deaths: number | null;
  pvp_kills: number | null;
  honor_points: number | null;
  hidden: boolean | null;
  pvp: unknown;
  top_pvp_rank: number | null;
  faction: string | null;
};
type AchievementRow = { character_id: string; kind: string; tier: AchievementTier | null };
type StatRow = { character_id: string; category: string; name: string; value: string };
type LegacyDef = { achievement_id: number; name: string; category: string; ui_points: number | null };
type LegacyRow = { user_id: string; achievement_id: number; completed: boolean; criteria: { text?: string; completed?: boolean }[] | null };
type RunData = {
  parses: Record<string, Record<string, { percent: number; runId: string; loggerId: string; metric: string }>>;
  bosses: { boss: string; location: string }[];
  runs: Record<string, number>;
};
// Mount and pet counts from the Forever armory (/api/leaderboards/collections)
type CollectionCounts = Record<string, { mounts: number; pets: number; mountsTotal: number; petsTotal: number }>;

type Who = "mains" | "plus" | "all" | "accounts";
type Entity = { key: string; name: string; title?: string | null; sub: string; cls: string | null; userId: string; characters: Character[] };
type Cell = {
  value: number | null;
  text?: string;
  color?: string;
  href?: string;
  // Compared, in order, when two rows have the same value (2026-12-09,
  // "my friends are tying for first place but I don't know why")
  tiebreak?: number[];
  // A small line under the value, and the hover text
  detail?: string;
  title?: string;
  // Points only: the badge tier this entry is closest to reaching, and its
  // badges, best tier first
  next?: NextTier | null;
  badges?: { kind: TieredAchievementKind; tier: AchievementTier }[];
};
type NextTier = { who: string; badge: string; tier: AchievementTier; have: number; need: number; gain: number };
const TIER_COLOR: Record<AchievementTier, string> = { Copper: "#c77b4a", Silver: "#c0c6cc", Gold: "#e6c25a", Platinum: "#8fd8e6" };
type Column = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  lowerIsBetter?: boolean;
  accountWide?: boolean;
  cell: (e: Entity) => Cell;
};

const DEFAULT_COLUMNS = ["points", "level", "parse", "clears", "legacy", "gold", "mounts", "pets", "deaths"];
const COLUMNS_KEY = "leaderboards.columns";
// Earlier default column sets: a browser (or link) still on one of these
// never chose it, so it gets today's defaults instead
const OLD_DEFAULTS = ["points,level,parse,clears,legacy,gold,deaths"];
const WHO: [Who, string][] = [
  ["mains", "Mains"],
  ["plus", "Mains + picks"],
  ["all", "All characters"],
  ["accounts", "Accounts"],
];

// Everything in Boss Kills that isn't one of these counts as a dungeon
// (same split as the character page's DungeonsCard).
const RAIDS = new Set(["Onyxia's Lair", "Molten Core", "Blackwing Lair", "Zul'Gurub", "Ruins of Ahn'Qiraj", "Temple of Ahn'Qiraj", "Ahn'Qiraj", "Naxxramas"]);

async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + PAGE - 1);
    if (error || !data) break;
    out.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return out;
}

// A statistic as a number: plain counts, or money text with coin icons
// (read as gold). "--" and anything unreadable is null.
function statNumber(value: string | null | undefined): number | null {
  if (typeof value !== "string") return null;
  if (value.includes("|T")) {
    let gold = 0;
    let found = false;
    const re = /(\d[\d,]*)\s*\|T[^|]*UI-(Gold|Silver|Copper)Icon[^|]*\|t/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value))) {
      found = true;
      const n = Number(m[1].replace(/,/g, ""));
      gold += m[2] === "Gold" ? n : m[2] === "Silver" ? n / 100 : n / 10000;
    }
    return found ? gold : null;
  }
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

const fmt = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
const sum = (list: (number | null)[]) => {
  const vals = list.filter((v): v is number => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};
const max = (list: (number | null)[]) => {
  const vals = list.filter((v): v is number => v != null);
  return vals.length ? Math.max(...vals) : null;
};
function groupBy<T>(list: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const t of list) {
    const k = key(t);
    const arr = m.get(k);
    if (arr) arr.push(t);
    else m.set(k, [t]);
  }
  return m;
}

function RankCell({ rank, tied }: { rank: number | null; tied?: boolean }) {
  const label = tied ? <span className="block text-center text-[9px] font-semibold uppercase tracking-wide text-amber-300/90">Tied</span> : null;
  if (rank === 1 || rank === 2 || rank === 3) {
    return (
      <span title={tied ? `Tied for ${ordinal(rank)} - see below the table` : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={RANK_ICON_SRC[rank]} alt={`Rank ${rank}`} draggable={false} className="mx-auto w-9 object-contain" />
        {label}
      </span>
    );
  }
  return (
    <span className="block text-center text-base font-bold text-gray-500">
      {rank ?? "–"}
      {label}
    </span>
  );
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const names = (list: string[]) => (list.length <= 2 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

export default function LeaderboardsPage() {
  const [loading, setLoading] = useState(true);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [displayNames, setDisplayNames] = useState<Record<string, string>>({});
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [recipes, setRecipes] = useState<Record<string, number>>({});
  const [legacyDefs, setLegacyDefs] = useState<LegacyDef[]>([]);
  const [legacyRows, setLegacyRows] = useState<LegacyRow[]>([]);
  const [runData, setRunData] = useState<RunData>({ parses: {}, bosses: [], runs: {} });
  const [collections, setCollections] = useState<CollectionCounts>({});
  const [me, setMe] = useState<string | null>(null);

  const [who, setWho] = useState<Who>("mains");
  const [columnIds, setColumnIds] = useState<string[]>(DEFAULT_COLUMNS);
  const [sortId, setSortId] = useState("points");
  const [picks, setPicks] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [pickQuery, setPickQuery] = useState("");
  // Set by the restore below, as state so the save effect only runs after
  // the restored values have rendered (a ref let it save the defaults over
  // them first).
  const [restored, setRestored] = useState(false);
  const tableRef = useRef<HTMLElement>(null);

  // The table's setup from the link, else this browser's last columns. Read
  // once after mount - the URL and localStorage don't exist while rendering
  // on the server, so this can't be a useState initialiser.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    let saved: unknown = null;
    try {
      saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "null");
    } catch {}
    const w = p.get("who") as Who | null;
    if (w && WHO.some(([x]) => x === w)) setWho(w);
    const cols = p.get("cols")?.split(",").filter(Boolean) ?? (Array.isArray(saved) ? (saved as string[]) : null);
    if (cols?.length && !OLD_DEFAULTS.includes(cols.join(","))) setColumnIds(cols);
    const s = p.get("sort");
    if (s) setSortId(s);
    const pk = p.get("picks")?.split(",").filter(Boolean);
    if (pk) setPicks(pk);
    setRestored(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!restored) return;
    const p = new URLSearchParams();
    if (who !== "mains") p.set("who", who);
    if (columnIds.join(",") !== DEFAULT_COLUMNS.join(",")) p.set("cols", columnIds.join(","));
    if (sortId !== "points") p.set("sort", sortId);
    if (who === "plus" && picks.length) p.set("picks", picks.join(","));
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(columnIds));
    } catch {}
  }, [restored, who, columnIds, sortId, picks]);

  useEffect(() => {
    async function load() {
      const [chars, profiles, ach, st, profs, defs, legacy, user] = await Promise.all([
        fetchAll<Character>("characters", "id, name, level, class, character_type, user_id, time_played_hours, money_copper, deaths, pvp_kills, honor_points, hidden, pvp, top_pvp_rank, faction"),
        fetchAll<{ id: string; display_name: string | null }>("profiles", "id, display_name"),
        fetchAll<AchievementRow>("achievements", "character_id, kind, tier"),
        fetchAll<StatRow>("character_statistics", "character_id, category, name, value"),
        fetchAll<{ character_id: string; recipes: unknown[] | null }>("character_professions", "character_id, recipes"),
        fetchAll<LegacyDef>("legacy_achievement_definitions", "achievement_id, name, category, ui_points"),
        fetchAll<LegacyRow>("account_legacy_achievements", "user_id, achievement_id, completed, criteria"),
        supabase.auth.getUser(),
      ]);
      setCharacters(chars.filter((c) => !c.hidden));
      const names: Record<string, string> = {};
      for (const p of profiles) if (p.display_name) names[p.id] = p.display_name;
      setDisplayNames(names);
      setAchievements(ach);
      setStats(st);
      const rec: Record<string, number> = {};
      for (const p of profs) rec[p.character_id] = (rec[p.character_id] ?? 0) + (Array.isArray(p.recipes) ? p.recipes.length : 0);
      setRecipes(rec);
      setLegacyDefs(defs);
      setLegacyRows(legacy);
      setMe(user.data.user?.id ?? null);
      setLoading(false);
      // Parses need the server (Forever Logs key); the table shows without them first
      try {
        const res = await fetch("/api/leaderboards/runs");
        if (res.ok) setRunData(await res.json());
      } catch {}
      // Collections come from the armory, also server-side and slower still
      try {
        const res = await fetch("/api/leaderboards/collections");
        if (res.ok) setCollections((await res.json()).counts ?? {});
      } catch {}
    }
    load();
  }, []);

  const statsBy = useMemo(() => groupBy(stats, (s) => s.character_id), [stats]);
  const tierBy = useMemo(() => {
    const m = new Map<string, Map<string, AchievementTier>>();
    for (const a of achievements) {
      if (!a.tier) continue;
      if (!m.has(a.character_id)) m.set(a.character_id, new Map());
      m.get(a.character_id)!.set(a.kind, a.tier);
    }
    return m;
  }, [achievements]);
  const legacyBy = useMemo(() => {
    const m = new Map<string, Map<number, LegacyRow>>();
    for (const r of legacyRows) {
      if (!m.has(r.user_id)) m.set(r.user_id, new Map());
      m.get(r.user_id)!.set(r.achievement_id, r);
    }
    return m;
  }, [legacyRows]);
  const pointDefs = useMemo(() => legacyDefs.filter((d) => (d.ui_points ?? 0) > 0), [legacyDefs]);

  // Every numeric statistic anyone has, for the search
  const statNames = useMemo(() => {
    const seen = new Map<string, { category: string; name: string }>();
    for (const s of stats) {
      const key = `${s.category}|${s.name}`;
      if (!seen.has(key) && statNumber(s.value) != null) seen.set(key, { category: s.category, name: s.name });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [stats]);

  // Every column there is
  const allColumns = useMemo(() => {
    const points = (c: Character) => {
      let t = 0;
      for (const tier of tierBy.get(c.id)?.values() ?? []) t += TIER_POINTS[tier];
      return t;
    };
    const clears = (c: Character) => {
      const byPlace = new Map<string, number>();
      for (const s of statsBy.get(c.id) ?? []) {
        if (s.category !== "Boss Kills") continue;
        const m = /^(.*?)\s+kills\s*(?:\((.*)\))?\s*$/i.exec(s.name);
        const place = m ? m[2] ?? m[1] : s.name;
        if (RAIDS.has(place)) continue;
        byPlace.set(place, Math.max(byPlace.get(place) ?? 0, statNumber(s.value) ?? 0));
      }
      let t = 0;
      for (const v of byPlace.values()) t += v;
      return t;
    };
    const parseAvg = (c: Character) => {
      const list = Object.values(runData.parses[c.id] ?? {});
      return list.length ? Math.round(list.reduce((a, p) => a + p.percent, 0) / list.length) : null;
    };
    const counter = (c: Character, kind: TieredAchievementKind) =>
      kind === "recipes" ? recipes[c.id] ?? 0 : kind === "addicted" ? c.time_played_hours ?? 0 : computeCounter(kind, statsBy.get(c.id) ?? []);
    const stat = (c: Character, category: string, name: string) => {
      const row = (statsBy.get(c.id) ?? []).find((s) => s.category === category && s.name === name);
      return row ? statNumber(row.value) : null;
    };
    const legacyDone = (userId: string) => {
      const rows = legacyBy.get(userId);
      return rows ? pointDefs.filter((d) => rows.get(d.achievement_id)?.completed).length : null;
    };
    const per = (e: Entity, f: (c: Character) => number | null, how: "sum" | "max" = "sum") => (how === "sum" ? sum : max)(e.characters.map(f));

    const cols: Column[] = [
      {
        id: "points",
        label: "Points",
        group: "Overall",
        hint: "Badge points: each badge counts its best tier - Copper 5, Silver 15, Gold 30, Platinum 50. Same points: more Platinum badges ranks higher, then Gold, then Silver",
        cell: (e) => {
          // How many badges at each tier, Platinum first, and which ones
          const count = [0, 0, 0, 0];
          const lines: string[] = [];
          const best = new Map<TieredAchievementKind, AchievementTier>();
          let next: NextTier | null = null;
          for (const c of e.characters) {
            const tiers = tierBy.get(c.id);
            for (const kind of TIERED_ACHIEVEMENT_KINDS) {
              const tier = tiers?.get(kind) ?? null;
              if (tier) {
                count[3 - TIER_RANK[tier]]++;
                const had = best.get(kind);
                if (!had || TIER_RANK[tier] > TIER_RANK[had]) best.set(kind, tier);
                lines.push(`${tierLabel(kind)}: ${tier} (${TIER_POINTS[tier]})${e.characters.length > 1 ? ` - ${c.name}` : ""}`);
              }
              // The next tier up, and how close it is
              const up = tier ? TIER_BY_RANK[TIER_RANK[tier] + 1] : "Copper";
              const goal = up ? tierThresholds(kind).find((t) => t.tier === up) : undefined;
              if (!up || !goal || goal.value <= 0) continue;
              const have = counter(c, kind);
              if (have >= goal.value) continue;
              if (!next || have / goal.value > next.have / next.need)
                next = { who: c.name, badge: tierLabel(kind), tier: up, have, need: goal.value, gain: TIER_POINTS[up] - (tier ? TIER_POINTS[tier] : 0) };
            }
          }
          const detail = count.map((n, i) => (n ? `${n} ${TIER_BY_RANK[3 - i]}` : null)).filter(Boolean).join(" · ");
          return {
            value: per(e, points),
            tiebreak: count,
            detail: detail || undefined,
            title: lines.length ? lines.sort().join("\n") : "No badges yet",
            next,
            badges: [...best.entries()]
              .map(([kind, tier]) => ({ kind, tier }))
              .sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || tierLabel(a.kind).localeCompare(tierLabel(b.kind))),
          };
        },
      },
      { id: "level", label: "Level", group: "Overall", cell: (e) => ({ value: per(e, (c) => c.level, "max") }) },
      {
        id: "parse",
        label: "Avg parse",
        group: "Overall",
        hint: "Average best parse per boss, from instance runs",
        cell: (e) => {
          const v = max(e.characters.map(parseAvg));
          return { value: v, color: v != null ? parseColor(v) : undefined };
        },
      },
      { id: "clears", label: "Dungeon clears", group: "Overall", cell: (e) => ({ value: per(e, clears) }) },
      { id: "runs", label: "Runs logged", group: "Overall", hint: "Instance runs from the combat log", cell: (e) => ({ value: per(e, (c) => runData.runs[c.id] ?? 0) }) },
      {
        id: "legacy",
        label: "Legacy",
        group: "Overall",
        hint: `Legacy Challenges done, of ${pointDefs.length}`,
        accountWide: true,
        cell: (e) => {
          const v = legacyDone(e.userId);
          return { value: v, text: v == null ? undefined : `${v}/${pointDefs.length}` };
        },
      },
      {
        id: "gold",
        label: "Gold",
        group: "Overall",
        cell: (e) => {
          const v = per(e, (c) => (c.money_copper ?? 0) / 10000);
          return { value: v, text: v == null ? undefined : `${fmt(Math.floor(v))}g` };
        },
      },
      {
        id: "mounts",
        label: "Mounts",
        group: "Overall",
        hint: "Mounts collected, from the Forever armory",
        cell: (e) => ({
          value: max(e.characters.map((c) => collections[c.id]?.mounts ?? null)),
          href: e.characters.length === 1 && collections[e.characters[0].id] ? `/character/${e.characters[0].id}/collections` : undefined,
        }),
      },
      {
        id: "pets",
        label: "Pets",
        group: "Overall",
        hint: "Pets collected, from the Forever armory",
        cell: (e) => ({
          value: max(e.characters.map((c) => collections[c.id]?.pets ?? null)),
          href: e.characters.length === 1 && collections[e.characters[0].id] ? `/character/${e.characters[0].id}/collections?tab=pets` : undefined,
        }),
      },
      {
        id: "played",
        label: "Played",
        group: "Overall",
        hint: "Hours played",
        cell: (e) => {
          const v = per(e, (c) => c.time_played_hours ?? 0);
          return { value: v, text: v == null ? undefined : `${fmt(v)}h` };
        },
      },
      { id: "deaths", label: "Deaths", group: "Overall", lowerIsBetter: true, cell: (e) => ({ value: per(e, (c) => c.deaths ?? 0) }) },
      { id: "pvp", label: "PvP kills", group: "Overall", cell: (e) => ({ value: per(e, (c) => c.pvp_kills ?? 0) }) },
      { id: "honor", label: "Honor", group: "Overall", cell: (e) => ({ value: per(e, (c) => c.honor_points ?? 0) }) },
    ];
    for (const kind of TIERED_ACHIEVEMENT_KINDS) {
      cols.push({
        id: `badge:${kind}`,
        label: tierLabel(kind),
        group: "Badges",
        cell: (e) => {
          const value = per(e, (c) => counter(c, kind), "max");
          let tier: AchievementTier | null = null;
          for (const c of e.characters) {
            const t = tierBy.get(c.id)?.get(kind);
            if (t && (!tier || TIER_RANK[t] > TIER_RANK[tier])) tier = t;
          }
          return { value, text: value == null ? undefined : `${fmt(value)}${tier ? ` · ${tier}` : ""}` };
        },
      });
    }
    for (const d of legacyDefs) {
      cols.push({
        id: `legacy:${d.achievement_id}`,
        label: d.name,
        group: "Legacy Challenges",
        hint: d.category,
        accountWide: true,
        cell: (e) => {
          const r = legacyBy.get(e.userId)?.get(d.achievement_id);
          if (!r) return { value: null };
          const crit = Array.isArray(r.criteria) ? r.criteria : [];
          const done = crit.filter((c) => c.completed).length;
          if (r.completed) return { value: crit.length + 1, text: "Done" };
          return { value: done, text: crit.length ? `${done}/${crit.length}` : "Not yet" };
        },
      });
    }
    for (const b of runData.bosses) {
      cols.push({
        id: `parse:${b.boss}`,
        label: b.boss,
        group: "Parses",
        hint: b.location,
        cell: (e) => {
          let best: { percent: number; runId: string; loggerId: string } | null = null;
          for (const c of e.characters) {
            const p = runData.parses[c.id]?.[b.boss];
            if (p && (!best || p.percent > best.percent)) best = p;
          }
          return best ? { value: best.percent, color: parseColor(best.percent), href: `/character/${best.loggerId}/runs/${best.runId}` } : { value: null };
        },
      });
    }
    for (const s of statNames) {
      cols.push({
        id: `stat:${s.category}|${s.name}`,
        label: s.name,
        group: "Statistics",
        hint: s.category,
        cell: (e) => {
          const v = per(e, (c) => stat(c, s.category, s.name));
          return { value: v, text: v == null ? undefined : fmt(v, 2) };
        },
      });
    }
    return cols;
  }, [tierBy, statsBy, runData, collections, recipes, legacyBy, pointDefs, legacyDefs, statNames]);

  const columnById = useMemo(() => new Map(allColumns.map((c) => [c.id, c])), [allColumns]);
  const columns = useMemo(() => columnIds.map((id) => columnById.get(id)).filter((c): c is Column => !!c), [columnIds, columnById]);
  const sortColumn = columnById.get(sortId) ?? columns[0];

  // Who's in the table
  const entities = useMemo<Entity[]>(() => {
    const asChar = (c: Character): Entity => ({
      key: c.id,
      name: c.name,
      title: shownTitle(c),
      sub: `Level ${c.level} ${c.class}${c.character_type && c.character_type !== "Main" && c.character_type !== "Unspecified" ? ` · ${c.character_type}` : ""}`,
      cls: c.class,
      userId: c.user_id,
      characters: [c],
    });
    if (who === "accounts") {
      return [...groupBy(characters, (c) => c.user_id).entries()].map(([userId, list]) => ({
        key: userId,
        name: displayNames[userId] ?? list[0].name,
        sub: `${list.length} character${list.length === 1 ? "" : "s"}`,
        cls: null,
        userId,
        characters: list,
      }));
    }
    if (who === "all") return characters.map(asChar);
    const mains = characters.filter((c) => c.character_type === "Main");
    if (who === "plus") return [...mains, ...characters.filter((c) => picks.includes(c.id) && c.character_type !== "Main")].map(asChar);
    return mains.map(asChar);
  }, [who, characters, displayNames, picks]);

  // Ranked by the sort column; ties share a place, blanks go last unranked
  const ranked = useMemo(() => {
    if (!sortColumn) return [];
    const dir = sortColumn.lowerIsBetter ? 1 : -1;
    const rows = entities.map((e) => {
      const sortCell = sortColumn.cell(e);
      return { e, cells: new Map(columns.map((c) => [c.id, c.cell(e)])), key: sortCell.value, tb: sortCell.tiebreak ?? [], sortCell };
    });
    // Same value: the column's tie-break (for Points, more Platinum badges,
    // then Gold, then Silver, then Copper). Still the same: a shared place.
    const tieOrder = (a: number[], b: number[]) => {
      for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return dir * ((a[i] ?? 0) - (b[i] ?? 0));
      return 0;
    };
    rows.sort(
      (a, b) =>
        (a.key == null ? (b.key == null ? 0 : 1) : b.key == null ? -1 : dir * (a.key - b.key) || tieOrder(a.tb, b.tb)) ||
        a.e.name.localeCompare(b.e.name),
    );
    const places: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const same = i > 0 && rows[i].key === rows[i - 1].key && tieOrder(rows[i].tb, rows[i - 1].tb) === 0;
      places.push(same ? places[i - 1] : i + 1);
    }
    const out = rows.map((r, i) => ({ ...r, rank: r.key == null ? null : places[i] }));
    const perRank = new Map<number, number>();
    for (const r of out) if (r.rank != null) perRank.set(r.rank, (perRank.get(r.rank) ?? 0) + 1);
    return out.map((r) => ({ ...r, tied: r.rank != null && (perRank.get(r.rank) ?? 0) > 1 }));
  }, [entities, columns, sortColumn]);

  // Who's first on each column shown (2026-12-09, "add a section to the
  // top of the page that says the highest on the leaderboard"). Ties use
  // the column's tie-break, like the table; a true tie lists everyone.
  const leaders = useMemo(() => {
    return columns.map((c) => {
      const dir = c.lowerIsBetter ? 1 : -1;
      let best: { e: Entity; cell: Cell }[] = [];
      for (const e of entities) {
        const cell = c.cell(e);
        if (cell.value == null) continue;
        if (!best.length) { best = [{ e, cell }]; continue; }
        const top = best[0].cell;
        let cmp = dir * (cell.value - top.value!);
        const a = cell.tiebreak ?? [], b = top.tiebreak ?? [];
        for (let i = 0; !cmp && i < Math.max(a.length, b.length); i++) cmp = dir * ((a[i] ?? 0) - (b[i] ?? 0));
        if (cmp < 0) best = [{ e, cell }];
        else if (cmp === 0) best.push({ e, cell });
      }
      return { column: c, best: best.sort((x, y) => x.e.name.localeCompare(y.e.name)) };
    });
  }, [entities, columns]);

  // Why rows share a place, or why one is ahead of another with the same
  // value, and what would change it
  const tieNotes = useMemo(() => {
    if (!sortColumn) return [];
    const notes: { key: string; text: string; next?: string[] }[] = [];
    const isPoints = sortColumn.id === "points";
    const byKey = new Map<number, typeof ranked>();
    for (const r of ranked) if (r.key != null) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
    for (const [key, group] of byKey) {
      if (group.length < 2) continue;
      const value = group[0].sortCell.text ?? fmt(key);
      const tied = group.filter((r) => r.tied);
      if (isPoints) {
        const ranks = [...new Set(tied.map((r) => r.rank!))];
        for (const rank of ranks) {
          const same = tied.filter((r) => r.rank === rank);
          const badges = same[0].sortCell.detail ?? "no badges";
          notes.push({
            key: `tie-${rank}`,
            text: `Tied for ${ordinal(rank)}: ${names(same.map((r) => r.e.name))} have ${value} points each from the same badges (${badges}). The next badge tier either of them reaches breaks it.`,
            next: same.map((r) => {
              const n = r.sortCell.next;
              return n
                ? `${r.e.name}: closest is ${n.badge} ${n.tier}${n.who !== r.e.name ? ` (${n.who})` : ""} at ${fmt(n.have)} / ${fmt(n.need)}, worth +${n.gain}`
                : `${r.e.name}: every badge is already Platinum`;
            }),
          });
        }
        // Same points but different places: say which tier decided it
        for (let i = 1; i < group.length; i++) {
          const a = group[i - 1], b = group[i];
          if (a.rank === b.rank) continue;
          const at = a.sortCell.tiebreak ?? [], bt = b.sortCell.tiebreak ?? [];
          const t = at.findIndex((n, j) => n !== (bt[j] ?? 0));
          const tier = TIER_BY_RANK[3 - t];
          notes.push({
            key: `split-${key}-${i}`,
            text: `${a.e.name} and ${b.e.name} both have ${value} points. ${a.e.name} is ${ordinal(a.rank!)} for having more ${tier} badges (${at[t]} vs ${bt[t] ?? 0}). ${b.e.name} moves ahead by earning more points, or the same points with more ${tier} badges.`,
            next: [a, b].map((r) => {
              const n = r.sortCell.next;
              return n
                ? `${r.e.name}: closest next tier is ${n.badge} ${n.tier}${n.who !== r.e.name ? ` (${n.who})` : ""} at ${fmt(n.have)} / ${fmt(n.need)}, worth +${n.gain}`
                : `${r.e.name}: every badge is already Platinum`;
            }),
          });
        }
      } else if (tied.length) {
        const rank = tied[0].rank!;
        notes.push({
          key: `tie-${key}`,
          text: `Tied for ${ordinal(rank)} on ${sortColumn.label}: ${names(tied.map((r) => r.e.name))} (${value} each). Rows with the same value share a place and are listed by name.`,
        });
      }
    }
    return notes;
  }, [ranked, sortColumn]);

  const search = query.trim().toLowerCase();
  const results = search
    ? allColumns.filter((c) => !columnIds.includes(c.id) && `${c.label} ${c.hint ?? ""} ${c.group}`.toLowerCase().includes(search)).slice(0, 40)
    : [];
  const resultGroups = [...new Set(results.map((r) => r.group))];
  const pickSearch = pickQuery.trim().toLowerCase();
  const pickResults = pickSearch
    ? characters.filter((c) => c.character_type !== "Main" && !picks.includes(c.id) && c.name.toLowerCase().includes(pickSearch)).slice(0, 8)
    : [];

  const addColumn = (id: string) => {
    setColumnIds((ids) => [...ids, id]);
    setSortId(id);
    setQuery("");
    // The new column lands on the right - bring it into view
    setTimeout(() => tableRef.current?.scrollTo({ left: tableRef.current.scrollWidth, behavior: "smooth" }), 50);
  };
  const removeColumn = (id: string) => {
    const rest = columnIds.filter((x) => x !== id);
    setColumnIds(rest);
    if (sortId === id) setSortId(rest[0] ?? "points");
  };

  if (loading) return <main className="mx-auto max-w-[1200px] p-4 md:p-6">Loading leaderboards...</main>;

  return (
    <main className="mx-auto max-w-[1200px] p-4 md:p-6">
      <h1 className="text-4xl font-bold">Leaderboards</h1>
      <p className="mt-1 text-gray-400">
        Everyone&apos;s mains side by side. Click a column to rank by it, or add anything to compare: a badge, a
        statistic, a Legacy Challenge or a boss parse.
      </p>

      {/* Who's first on each board */}
      {leaders.some((l) => l.best.length) && (
        <section className="mt-4">
          <h2 className="mb-2 text-xs uppercase tracking-wide text-gray-500">Leading now</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {leaders.map(({ column: c, best }) => {
              const top = best[0];
              const active = c.id === sortColumn?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSortId(c.id)}
                  title={`Rank the table by ${c.label}`}
                  className={`flex min-w-0 items-center gap-2 rounded-lg border p-2 text-left ${
                    active ? "border-[#c9a566]/60 bg-[#c9a566]/10" : "border-neutral-700 bg-neutral-900/40 hover:bg-neutral-800/60"
                  }`}
                >
                  {top?.e.cls ? (
                    <GameIcon src={who === "accounts" ? null : characterAvatarUrl(top.e.key)} name={classIcon(top.e.cls)} label={top.e.cls} size={32} round />
                  ) : null}
                  <div className="min-w-0">
                    <div className="truncate text-[11px] uppercase tracking-wide text-gray-500">{c.lowerIsBetter ? `Fewest ${c.label.toLowerCase()}` : c.label}</div>
                    {top ? (
                      <>
                        <div className="text-sm font-semibold leading-tight text-white [overflow-wrap:anywhere]">
                          {best.length > 1 ? `${top.e.name} +${best.length - 1} tied` : top.e.name}
                        </div>
                        <div className="truncate text-xs tabular-nums text-[#c9a566]" style={top.cell.color ? { color: top.cell.color } : undefined}>
                          {top.cell.text ?? fmt(top.cell.value!)}
                        </div>
                      </>
                    ) : (
                      <div className="text-sm text-gray-600">Nobody yet</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Who's in it */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="w-20 text-xs uppercase tracking-wide text-gray-500">Who</span>
        {WHO.map(([w, label]) => (
          <button
            key={w}
            type="button"
            onClick={() => setWho(w)}
            className={`rounded px-3 py-1.5 text-sm font-semibold ${who === w ? "bg-red-700 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {who === "plus" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 sm:pl-[88px]">
          {picks.map((id) => {
            const c = characters.find((x) => x.id === id);
            if (!c) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPicks((p) => p.filter((x) => x !== id))}
                className="rounded border border-neutral-700 bg-neutral-900/60 px-2 py-1 text-sm text-gray-200 hover:border-red-700"
                title="Remove"
              >
                {c.name} ✕
              </button>
            );
          })}
          <div className="relative">
            <input
              value={pickQuery}
              onChange={(e) => setPickQuery(e.target.value)}
              placeholder="Add an alt..."
              className="w-48 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm"
            />
            {pickSearch && (
              <ul className="absolute z-30 mt-1 w-64 rounded border border-neutral-700 bg-neutral-900 p-1 shadow-lg">
                {pickResults.length === 0 && <li className="px-2 py-1 text-sm text-gray-500">No alts match.</li>}
                {pickResults.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicks((p) => [...p, c.id]);
                        setPickQuery("");
                      }}
                      className="flex w-full justify-between gap-2 rounded px-2 py-1 text-left text-sm hover:bg-neutral-800"
                    >
                      <span>{c.name}</span>
                      <span className="text-xs text-gray-500">
                        {c.class} · {displayNames[c.user_id] ?? ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* What's compared */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="w-20 text-xs uppercase tracking-wide text-gray-500">Comparing</span>
        {columns.map((c) => (
          <span key={c.id} className="flex items-center gap-1.5 rounded border border-neutral-700 bg-neutral-900/60 px-2 py-1 text-sm text-gray-200">
            {c.label}
            <button type="button" onClick={() => removeColumn(c.id)} className="text-gray-500 hover:text-red-400" aria-label={`Remove ${c.label}`}>
              ✕
            </button>
          </span>
        ))}
        <div className="relative">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) addColumn(results[0].id);
              if (e.key === "Escape") setQuery("");
            }}
            placeholder="+ Add a badge, stat, Legacy, boss..."
            className="w-64 rounded border border-[#c9a566]/50 bg-neutral-900 px-2 py-1 text-sm placeholder:text-gray-500 focus:border-[#c9a566] focus:outline-none"
          />
          {search && (
            <div className="absolute z-30 mt-1 max-h-80 w-80 max-w-[90vw] overflow-y-auto rounded border border-neutral-700 bg-neutral-900 p-1 shadow-lg">
              {results.length === 0 && <p className="px-2 py-1 text-sm text-gray-500">Nothing matches.</p>}
              {resultGroups.map((g) => (
                <div key={g}>
                  <p className="px-2 pt-2 text-[11px] uppercase tracking-wide text-gray-500">{g}</p>
                  {results
                    .filter((r) => r.group === g)
                    .map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => addColumn(r.id)}
                        className="flex w-full justify-between gap-2 rounded px-2 py-1 text-left text-sm hover:bg-neutral-800"
                      >
                        <span className="truncate">{r.label}</span>
                        {r.hint && <span className="shrink-0 truncate text-xs text-gray-500">{r.hint}</span>}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          )}
        </div>
        {columnIds.join(",") !== DEFAULT_COLUMNS.join(",") && (
          <button
            type="button"
            onClick={() => {
              setColumnIds(DEFAULT_COLUMNS);
              setSortId("points");
            }}
            className="text-sm text-gray-400 hover:text-white hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      {/* The table */}
      <section ref={tableRef} className="mt-4 overflow-x-auto rounded-lg border border-neutral-700 bg-neutral-900/40">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-xs text-gray-400">
              <th className="sticky left-0 z-10 w-14 min-w-14 bg-neutral-900 p-2 text-center font-normal">#</th>
              <th className="sticky left-14 z-10 min-w-[170px] bg-neutral-900 p-2 text-left font-normal">{who === "accounts" ? "Account" : "Character"}</th>
              {columns.map((c) => {
                const active = c.id === sortColumn?.id;
                const title = [c.hint, c.accountWide ? "Account-wide" : null, c.lowerIsBetter ? "Fewest ranks first" : null].filter(Boolean).join(" · ");
                return (
                  <th key={c.id} className="bg-neutral-900 p-0 text-right font-normal">
                    <button
                      type="button"
                      onClick={() => setSortId(c.id)}
                      title={title || undefined}
                      className={`w-full whitespace-nowrap px-3 py-2 text-right hover:text-white ${active ? "font-semibold text-[#c9a566]" : ""}`}
                    >
                      {c.label}
                      {active ? (c.lowerIsBetter ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ranked.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="p-6 text-center text-gray-500">
                  Nobody here yet.
                </td>
              </tr>
            )}
            {ranked.map(({ e, cells, rank, tied }) => {
              const mine = me != null && e.userId === me;
              const stickyBg = mine ? "bg-[#2a2418]" : "bg-neutral-900";
              return (
                <tr key={e.key} className={mine ? "bg-[#c9a566]/10" : "hover:bg-neutral-800/40"}>
                  <td className={`sticky left-0 z-10 border-t border-neutral-800 p-1.5 ${stickyBg}`}>
                    <RankCell rank={rank} tied={tied} />
                  </td>
                  <td className={`sticky left-14 z-10 border-t border-neutral-800 p-2 ${stickyBg}`}>
                    <div className="flex items-center gap-2">
                      {e.cls ? <GameIcon src={who === "accounts" ? null : characterAvatarUrl(e.key)} name={classIcon(e.cls)} label={e.cls} size={28} round /> : null}
                      <div className="min-w-0">
                        <TitleLine title={e.title} className="text-[9px] leading-tight" />
                        <Link
                          href={who === "accounts" ? `/account/${e.userId}` : `/character/${e.key}`}
                          className="block truncate font-semibold text-white hover:underline"
                        >
                          {e.name}
                        </Link>
                        <div className="truncate text-xs text-gray-500">
                          {e.sub}
                          {who !== "accounts" && displayNames[e.userId] ? (
                            <>
                              {" · "}
                              <Link href={`/account/${e.userId}`} className="text-amber-400/80 hover:underline">
                                {displayNames[e.userId]}
                              </Link>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </td>
                  {columns.map((c) => {
                    const cell = cells.get(c.id)!;
                    const active = c.id === sortColumn?.id;
                    const text = cell.value == null ? "–" : cell.text ?? fmt(cell.value);
                    return (
                      <td
                        key={c.id}
                        className={`whitespace-nowrap border-t border-neutral-800 px-3 py-2 text-right tabular-nums ${
                          cell.value == null ? "text-gray-600" : active ? "font-semibold text-white" : "text-gray-300"
                        } ${active ? "bg-[#c9a566]/10" : ""}`}
                        style={cell.color && cell.value != null ? { color: cell.color } : undefined}
                        title={cell.title}
                      >
                        {cell.href ? (
                          <Link href={cell.href} className="hover:underline">
                            {text}
                          </Link>
                        ) : (
                          text
                        )}
                        {cell.detail && c.id === "points" ? <TierCounts counts={cell.tiebreak ?? []} /> : null}
                        {cell.badges?.length ? <BadgeIcons badges={cell.badges} /> : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {tieNotes.length ? (
        <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-gray-200">
          {tieNotes.map((n) => (
            <div key={n.key} className="mt-1 first:mt-0">
              <p>{n.text}</p>
              {n.next ? (
                <ul className="mt-1 list-disc pl-5 text-xs text-gray-400">
                  {n.next.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <p className="mt-2 text-xs text-gray-500">
        <span className="text-gray-400">Points</span> come from badges: each badge counts once, at its best tier (Copper 5,
        Silver 15, Gold 30, Platinum 50). Hover a points total to see its badges. With the same points, more Platinum
        badges ranks higher, then Gold, then Silver; still the same and it&apos;s a shared place.{" "}
        Legacy Challenges are account-wide, so every character on an account shows the same number. Accounts add up
        their characters (best value for level, badges and parses). Parses come from{" "}
        <a href="https://foreverlogs.gg" target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
          Forever Logs
        </a>
        , and{" "}
        <Link href="/leaderboards/parses" className="text-blue-400 hover:underline">
          every boss has its own parse board
        </Link>
        .
      </p>
    </main>
  );
}

// Badges at each tier under a points total: Platinum, Gold, Silver, Copper,
// each a tier medal with its count
function TierCounts({ counts }: { counts: number[] }) {
  return (
    <span className="mt-1 flex justify-end gap-2 text-[11px] font-semibold">
      {counts.map((n, i) => {
        const tier = TIER_BY_RANK[3 - i];
        return n ? (
          <span key={tier} className="flex items-center gap-0.5" style={{ color: TIER_COLOR[tier] }} title={`${n} ${tier} badge${n === 1 ? "" : "s"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={TIER_MEDAL_SRC[tier]} alt={tier} className="h-4 w-4 object-contain" draggable={false} />
            {n}
          </span>
        ) : null;
      })}
    </span>
  );
}

// Every badge behind a points total, in its tier frame (hover for its name)
function BadgeIcons({ badges }: { badges: { kind: TieredAchievementKind; tier: AchievementTier }[] }) {
  return (
    <span className="mt-1 ml-auto flex w-[196px] flex-wrap justify-end gap-0.5">
      {badges.map(({ kind, tier }) => {
        const icon = TIERED_LOCAL_ICONS[kind];
        const label = `${tierLabel(kind)} - ${tier}`;
        return icon ? (
          <TierFramedIcon key={kind} icon={icon} tier={tier} label={label} size={22} />
        ) : (
          <BadgePlaceholder key={kind} tier={tier} label={label} size={22} round />
        );
      })}
    </span>
  );
}
