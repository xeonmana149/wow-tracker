"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import {
  buildLegacyAchievementItems,
  groupByLegacyCategory,
  legacyCategoryGroup,
  type AchievementBoardItem,
  type LegacyAchievementRow,
} from "./achievementBoard";
import { iconUrlForFileId } from "../lib/icons";

// Account-wide Legacy Challenges browser (2026-09-27 rework) - the real
// Blizzard Achievements pane, synced into account_legacy_achievements
// (sql/items-migration-25.sql). This used to live on each character's own
// /achievements page, but completion here is the same no matter which
// character on the account is logged in when you sync (confirmed in-game),
// so it moved to its own top-level tab instead of being duplicated per
// character. Since 2026-12-09 it's laid out like the in-game pane: a Legacy
// Points bar across the top, a category tree with search and filters on the
// left, and the chosen category's challenges on the right (an overview of
// every category's progress when none is chosen). The points are shown for
// flavor only and never feed the leaderboards' Overall score.
export default function AccountLegacyPage() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [items, setItems] = useState<AchievementBoardItem[]>([]);
  // What the right-hand pane shows (2026-12-09, "lay out the legacy page
  // more like the in game version"): the overview, or one category of the
  // tree, maybe narrowed to one of its sub-categories
  const [view, setView] = useState<View>({ kind: "overview" });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "completed" | "incomplete">("all");
  // "show which ones earn you legacy points and which give nothing" (2026-09-27)
  const [pointFilter, setPointFilter] = useState<"all" | "earns" | "none">("all");

  // Picking a category opens it in the tree; picking it again closes it
  function pick(group: string, sub: string | null) {
    setSearch("");
    const again = view.kind === "group" && view.group === group && !view.sub && !sub;
    setView({ kind: "group", group, sub });
    if (sub) return;
    setOpen((prev) => {
      const next = new Set(prev);
      if (again && next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  useEffect(() => {
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        setSignedIn(false);
        setLoading(false);
        return;
      }
      setSignedIn(true);

      // Definitions (name/icon/category/points) are shared across every
      // account (2026-10-03 - see sql/legacy-achievement-shared-reference.sql);
      // only completed/criteria actually belong to this account. Two plain
      // queries merged here client-side, rather than a Supabase embedded
      // join, to keep this page working the same way whether or not a
      // foreign key relationship is set up between the two tables yet.
      const [{ data: definitionRows }, { data: completionRows }, { data: professionRows }] = await Promise.all([
        supabase
          .from("legacy_achievement_definitions")
          .select("achievement_id, category, name, description, icon, points, ui_points"),
        supabase
          .from("account_legacy_achievements")
          .select("achievement_id, completed, completed_at, criteria")
          .eq("user_id", userData.user.id),
        supabase
          .from("character_professions")
          .select("profession, skill, characters!inner(user_id)")
          .eq("characters.user_id", userData.user.id),
      ]);

      // Tradeskill challenges from the account's real skills (2026-12-03):
      // the game's achievement API kept "150 Alchemy Skill" incomplete on an
      // account with 150 Alchemy, so a criterion like "<N> <Profession>
      // Skill" also counts as done once any character has that skill.
      const bestSkill = new Map<string, number>();
      for (const p of professionRows ?? []) {
        const key = String(p.profession).toLowerCase();
        bestSkill.set(key, Math.max(bestSkill.get(key) ?? 0, Number(p.skill) || 0));
      }
      const skillDone = (text: unknown) => {
        const m = /^(\d+)\s+(.+?)\s+Skill$/i.exec(String(text ?? "").trim());
        return !!m && (bestSkill.get(m[2].toLowerCase()) ?? 0) >= Number(m[1]);
      };
      for (const c of completionRows ?? []) {
        const criteria = Array.isArray(c.criteria) ? (c.criteria as { text?: string; completed?: boolean }[]) : [];
        if (c.completed || criteria.length === 0 || !criteria.some((cr) => skillDone(cr.text))) continue;
        c.criteria = criteria.map((cr) => (skillDone(cr.text) ? { ...cr, completed: true } : cr));
        c.completed = c.criteria.every((cr: { completed?: boolean }) => cr.completed);
      }

      const definitionById = new Map((definitionRows ?? []).map((d) => [d.achievement_id, d]));
      const merged: LegacyAchievementRow[] = (completionRows ?? [])
        .map((c) => {
          const def = definitionById.get(c.achievement_id);
          // A completion row with no matching definition shouldn't normally
          // happen (every achievement_id a sync can report also writes its
          // own definition in the same sync - see lib/importLogic.ts), but
          // skip defensively rather than showing a blank/nameless card if
          // one ever turns up out of order.
          if (!def) return null;
          return {
            achievement_id: c.achievement_id,
            category: def.category,
            name: def.name,
            description: def.description,
            completed: c.completed,
            completed_at: c.completed_at ?? null,
            criteria: c.criteria,
            icon: def.icon,
            points: def.points,
            ui_points: def.ui_points,
          };
        })
        .filter((r): r is LegacyAchievementRow => r !== null);

      setItems(buildLegacyAchievementItems(merged));
      setLoading(false);
    }
    load();
  }, []);

  const totalPoints = useMemo(() => items.reduce((sum, i) => sum + i.points, 0), [items]);
  // The game's own total: every challenge that earns points (65)
  const maxPoints = useMemo(() => items.reduce((sum, i) => sum + (i.legacyPointValue ?? 0), 0), [items]);

  const tree = useMemo(() => buildTree(items), [items]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (q) {
        if (!`${i.name} ${i.description} ${(i.criteria ?? []).map((c) => c.text).join(" ")}`.toLowerCase().includes(q)) return false;
      } else if (view.kind === "group") {
        if (legacyCategoryGroup(i.legacyCategory) !== view.group) return false;
        if (view.sub && i.legacyCategory !== view.sub) return false;
      }
      if (show === "completed" && !isDone(i)) return false;
      if (show === "incomplete" && isDone(i)) return false;
      if (pointFilter === "earns" && !((i.legacyPointValue ?? 0) > 0)) return false;
      if (pointFilter === "none" && (i.legacyPointValue ?? 0) > 0) return false;
      return true;
    });
  }, [items, search, view, show, pointFilter]);

  // In the tree's order (groups, then rank order within them)
  const listed = useMemo(() => groupByLegacyCategory(visible).flatMap(([, list]) => list), [visible]);

  if (loading) {
    return <main className="mx-auto max-w-6xl p-4 text-white md:p-6">Loading legacy challenges...</main>;
  }

  if (!signedIn) {
    return (
      <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
        <h1 className="text-3xl font-bold">Legacy Challenges</h1>
        <p className="mt-4 text-sm text-gray-400">
          <Link href="/login" className="text-amber-400 hover:underline">
            Sign in
          </Link>{" "}
          to see your account&apos;s Legacy Challenges.
        </p>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
        <h1 className="text-3xl font-bold">Legacy Challenges</h1>
        <p className="mt-4 text-sm text-gray-400">
          Nothing synced yet - run the addon (v1.8.7+) at least once with the Achievements panel open in-game on any
          character, then sync.
        </p>
      </main>
    );
  }

  const doneOf = (list: AchievementBoardItem[]) => list.filter(isDone).length;
  const heading =
    search.trim() !== ""
      ? `Search: “${search.trim()}”`
      : view.kind === "group"
      ? view.sub ?? view.group
      : "Overview";

  return (
    <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
      <h1 className="text-3xl font-bold">🏆 Legacy Challenges</h1>
      <p className="text-xs text-gray-500">Blizzard&apos;s own Legacy Challenges pane, account-wide: the same for every character.</p>

      <div className="mt-4 overflow-hidden rounded-lg border border-amber-900/50 bg-neutral-950/70 shadow-lg shadow-black/40">
        {/* The points bar across the top, as in game */}
        <div className="flex items-center gap-3 border-b border-amber-900/40 bg-gradient-to-b from-neutral-900 to-neutral-950 px-4 py-3">
          <PointShield value={totalPoints} size={44} />
          <div className="relative h-7 flex-1 overflow-hidden rounded border border-amber-800/70 bg-black">
            <div
              className="h-full bg-gradient-to-b from-green-500 to-green-800"
              style={{ width: `${maxPoints ? Math.min(100, (totalPoints / maxPoints) * 100) : 0}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-white [text-shadow:0_1px_2px_#000]">
              Legacy Points {totalPoints} / {maxPoints}
            </span>
          </div>
        </div>

        <div className="flex flex-col md:flex-row">
          {/* Category tree */}
          <aside className="border-b border-amber-900/40 p-3 md:w-64 md:shrink-0 md:border-b-0 md:border-r">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 Search"
              className="w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm placeholder:text-gray-500"
            />
            <div className="mt-2 flex gap-2">
              <select
                value={show}
                onChange={(e) => setShow(e.target.value as typeof show)}
                className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-1 py-1 text-xs"
                aria-label="Show"
              >
                <option value="all">All</option>
                <option value="completed">Completed</option>
                <option value="incomplete">Incomplete</option>
              </select>
              <select
                value={pointFilter}
                onChange={(e) => setPointFilter(e.target.value as typeof pointFilter)}
                className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-1 py-1 text-xs"
                aria-label="Legacy Points"
              >
                <option value="all">Any points</option>
                <option value="earns">Earns points</option>
                <option value="none">No points</option>
              </select>
            </div>

            <nav className="mt-3 flex max-h-80 flex-col gap-1 overflow-y-auto md:max-h-none">
              <TreeButton active={view.kind === "overview" && !search} onClick={() => { setSearch(""); setView({ kind: "overview" }); }}>
                <span>Overview</span>
              </TreeButton>
              {tree.map((g) => {
                const isOpen = open.has(g.name);
                const active = !search && view.kind === "group" && view.group === g.name;
                return (
                  <div key={g.name}>
                    <TreeButton active={active && !view.sub} onClick={() => pick(g.name, null)}>
                      <span>{g.name}</span>
                      <span className="ml-auto flex items-center gap-2">
                        <span className="text-[11px] font-normal text-gray-400">
                          {doneOf(g.items)}/{g.items.length}
                        </span>
                        {g.subs.length > 1 ? <span className="w-3 text-center font-bold text-amber-300">{isOpen ? "−" : "+"}</span> : <span className="w-3" />}
                      </span>
                    </TreeButton>
                    {isOpen && g.subs.length > 1 ? (
                      <div className="ml-3 mt-1 flex flex-col gap-1">
                        {g.subs.map((s) => (
                          <TreeButton key={s.name} small active={active && view.sub === s.name} onClick={() => pick(g.name, s.name)}>
                            <span>{s.name}</span>
                            <span className="ml-auto text-[11px] font-normal text-gray-500">
                              {doneOf(s.items)}/{s.items.length}
                            </span>
                          </TreeButton>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </aside>

          {/* The chosen category's challenges */}
          <section className="min-w-0 flex-1 p-3 md:p-4">
            <h2 className="mb-3 text-lg font-bold text-amber-200">{heading}</h2>
            {view.kind === "overview" && !search ? (
              <Overview tree={tree} items={items} onPick={pick} />
            ) : listed.length === 0 ? (
              <p className="text-sm text-gray-500">Nothing here matches.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {listed.map((item) => (
                  <LegacyCard key={item.key} item={item} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

type View = { kind: "overview" } | { kind: "group"; group: string; sub: string | null };
type TreeGroup = { name: string; items: AchievementBoardItem[]; subs: { name: string; items: AchievementBoardItem[] }[] };

// Done means every step is done (a multi-step challenge can be partway
// through a tier and still not finished)
function isDone(i: AchievementBoardItem): boolean {
  return i.criteria && i.criteria.length ? i.criteria.every((c) => c.completed) : i.earned;
}

// Adventure's sub-categories in the game's order; the rest alphabetical
const SUB_ORDER = ["Adventure", "Season Journey", "Explorer", "Eastern Kingdoms", "Kalimdor", "Reputations"];

function buildTree(items: AchievementBoardItem[]): TreeGroup[] {
  return groupByLegacyCategory(items).map(([name, list]) => {
    const subs = new Map<string, AchievementBoardItem[]>();
    for (const i of list) {
      const s = i.legacyCategory ?? name;
      subs.set(s, [...(subs.get(s) ?? []), i]);
    }
    const order = (s: string) => (SUB_ORDER.includes(s) ? SUB_ORDER.indexOf(s) : 99);
    return {
      name,
      items: list,
      subs: [...subs.entries()].map(([n, l]) => ({ name: n, items: l })).sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name)),
    };
  });
}

function TreeButton({ active, small, onClick, children }: { active: boolean; small?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded border px-2 text-left font-semibold transition-colors ${
        small ? "py-1 text-sm" : "py-1.5 text-[15px]"
      } ${
        active
          ? "border-amber-600 bg-amber-900/40 text-amber-100"
          : "border-amber-950/80 bg-gradient-to-b from-[#2a1d12] to-[#1a120b] text-amber-200/90 hover:border-amber-800 hover:text-amber-100"
      }`}
    >
      {children}
    </button>
  );
}

// The points shield with its crown, as in game
function PointShield({ value, size = 34, dim = false }: { value: number; size?: number; dim?: boolean }) {
  const stroke = dim ? "#6b6b6b" : "#c9a566";
  return (
    <svg width={size * 0.8} height={size} viewBox="0 0 32 40" aria-label={`${value} Legacy Point${value === 1 ? "" : "s"}`} className="shrink-0">
      <path d="M9 8 L11 3 L13.5 6.5 L16 2 L18.5 6.5 L21 3 L23 8 Z" fill={stroke} />
      <path d="M4 9 H28 V22 C28 30 22 35 16 38 C10 35 4 30 4 22 Z" fill="#120d08" stroke={stroke} strokeWidth="2" />
      <text x="16" y="27" textAnchor="middle" fontSize={value >= 10 ? 12 : 14} fontWeight="700" fill={dim ? "#8a8a8a" : "#f3e2b3"}>
        {value}
      </text>
    </svg>
  );
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: "2-digit", month: "2-digit", day: "2-digit" });
}

// One challenge, laid out like the in-game pane: icon, name and
// description, the date it was done, and its points shield
function LegacyCard({ item }: { item: AchievementBoardItem }) {
  const [expanded, setExpanded] = useState(false);
  const done = isDone(item);
  const criteria = item.criteria ?? [];
  const stepsDone = criteria.filter((c) => c.completed).length;
  const icon = iconUrlForFileId(item.remoteIcon);
  return (
    <div
      className={`rounded border p-3 ${
        done ? "border-amber-800/60 bg-gradient-to-r from-[#21180f] to-neutral-900/80" : "border-neutral-800 bg-neutral-900/50"
      }`}
    >
      <div className="flex items-start gap-3">
        <span className={`block h-14 w-14 shrink-0 overflow-hidden rounded border-2 ${done ? "border-amber-700/80" : "border-neutral-700"}`}>
          {icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={icon} alt="" className={`h-full w-full object-cover ${done ? "" : "opacity-60 grayscale"}`} />
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`text-lg font-semibold leading-tight ${done ? "text-white" : "text-gray-400"}`}>{item.name}</div>
          <div className={`mt-1 text-sm ${done ? "text-gray-200" : "text-gray-500"}`}>{item.description}</div>
          {criteria.length > 1 ? (
            <>
              {!done ? (
                <div className="mt-2 flex max-w-sm items-center gap-2">
                  <div className="h-3 flex-1 overflow-hidden rounded-sm border border-neutral-700 bg-black">
                    <div className="h-full bg-gradient-to-b from-green-500 to-green-800" style={{ width: `${(stepsDone / criteria.length) * 100}%` }} />
                  </div>
                  <span className="text-[11px] text-gray-400">
                    {stepsDone}/{criteria.length}
                  </span>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-400/80 hover:text-amber-300"
              >
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-amber-700/70 bg-neutral-950 text-[10px] leading-none">
                  {expanded ? "−" : "+"}
                </span>
                {expanded ? "Hide steps" : "Show steps"}
              </button>
              {expanded ? (
                <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 text-xs lg:grid-cols-2">
                  {criteria.map((c, n) => (
                    <li key={n} className={`flex gap-1.5 ${c.completed ? "text-gray-200" : "text-gray-500"}`}>
                      <span className={`shrink-0 ${c.completed ? "text-green-400" : "text-gray-600"}`}>{c.completed ? "✓" : "○"}</span>
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {done ? (
            <span className="flex items-center gap-1 text-sm text-amber-200">
              {item.earnedAt ? shortDate(item.earnedAt) : null}
              <span className="text-green-400">✓</span>
            </span>
          ) : (
            <span className="h-5" />
          )}
          {(item.legacyPointValue ?? 0) > 0 ? (
            <PointShield value={item.legacyPointValue ?? 0} dim={!done} />
          ) : (
            <span className="text-[10px] text-gray-600" title="Doesn't count toward Legacy Points">
              No points
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// The overview: each category's progress, and the latest finished challenges
function Overview({ tree, items, onPick }: { tree: TreeGroup[]; items: AchievementBoardItem[]; onPick: (group: string, sub: string | null) => void }) {
  const recent = items
    .filter((i) => isDone(i) && i.earnedAt)
    .sort((a, b) => (b.earnedAt ?? "").localeCompare(a.earnedAt ?? ""))
    .slice(0, 5);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">Progress</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {tree.map((g) => {
            const done = g.items.filter(isDone).length;
            return (
              <button key={g.name} type="button" onClick={() => onPick(g.name, null)} className="rounded border border-neutral-800 bg-neutral-900/60 p-2 text-left hover:border-amber-800">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold text-amber-200">{g.name}</span>
                  <span className="text-gray-400">
                    {done}/{g.items.length}
                  </span>
                </div>
                <div className="mt-1 h-3 overflow-hidden rounded-sm border border-neutral-700 bg-black">
                  <div className="h-full bg-gradient-to-b from-green-500 to-green-800" style={{ width: `${g.items.length ? (done / g.items.length) * 100 : 0}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">Recently completed</h3>
        {recent.length ? (
          <div className="flex flex-col gap-2">
            {recent.map((i) => (
              <LegacyCard key={i.key} item={i} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">Nothing with a completion date yet.</p>
        )}
      </div>
    </div>
  );
}
