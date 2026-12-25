// Server only. One run laid out for the Performance page (2026-12-22, the
// Performance redesign): how one player did in it boss by boss, their
// abilities, loot and Pre-BiS list, the group, and how it compares with
// their earlier runs. All of it from the stored runs (lib/runCache); the
// Warcraft Logs parses are asked for afterwards by the page
// (app/api/runs/parses), so a run opens without waiting for them.

import type { ListKind } from "./bisSlots";
import { listsOf, type TrackedList } from "./trackedLists";
import type { Attempt, Boss, Detail, Kind, Loot, Mark, Member, Metric, PreBis, Scope, Spell, Summary, Visit } from "../app/runs/review/model";
import { SLOT_INVENTORY } from "./bisSlots";
import { bossEntry, bossName, bossUrl, dungeonHeaderUrl } from "./foreverDungeons";
import { instanceBossList } from "./foreverLogs";
import { iconUrlForFileId, wowIconUrl } from "./icons";
import { instanceArtUrl } from "./instanceArt";
import { gameUpdates } from "./gameUpdates";
import { itemPlaces } from "./collectionLog";
import { otherWings, sourceHere, wholePlace } from "./instanceWings";
import { itemSources } from "./itemSources";
import { mergeSessions, ownParts, type AddonSession } from "./runAddon";
import { coachRun } from "./runCoach";
import { progressOf } from "./runProgress";
import { runUpdates } from "./patchNotes";
import { runStatus, summarizeBosses, timeSplit } from "./runBosses";
import { cachedRuns } from "./runCache";
import { identify } from "./runClass";
import { groupRoles, roleIn } from "./runRole";
import { isRaid, joinSplitRuns, mergeSameRuns, type RunBossPlayer, type RunPlayer, type RunRow, type RunSpell } from "./runs";
import { fixedSpellIcon, itemIconUrls, spellIconUrls } from "./spellIcons";
import { cleanOwned } from "./ownedGear";
import { supabase } from "./supabase";

type Logged = RunRow & { parts: string[]; characters: { name: string; class: string | null } | null };
export type ReviewRun = Logged & { alsoLoggedBy: Logged[] };
type Tracked = { id: string; name: string; class: string | null; level: number | null; user_id: string | null; ruleset: string | null };

const low = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const same = (a: string | null | undefined, b: string | null | undefined) => !!a && low(a) === low(b);

// Every run, newest first, each once however many of us logged it, and with
// only the loot that dropped in it
export async function reviewRuns(): Promise<ReviewRun[]> {
  const rows = (await cachedRuns()) as unknown as Logged[];
  const runs = mergeSameRuns(joinSplitRuns(rows)).filter((r) => r.data?.group?.some((p) => p.name)) as ReviewRun[];
  const own = ownParts(runs);
  for (const r of runs)
    for (const l of [r, ...r.alsoLoggedBy])
      if (l.data.addon) l.data = { ...l.data, addon: Object.fromEntries(Object.keys(l.data.addon).map((who) => [who, own.get(r.id)![who]])) };
  return runs;
}

export const findRun = (runs: ReviewRun[], id: string | undefined) =>
  id ? runs.find((r) => [r, ...r.alsoLoggedBy].some((c) => c.id === id || c.parts?.includes(id))) ?? null : null;

export const kindOf = (r: RunRow): Kind => (isRaid(r) ? "raids" : "dungeons");

export async function trackedCharacters(): Promise<Tracked[]> {
  const { data } = await supabase.from("characters").select("id, name, class, level, user_id, ruleset").limit(1000);
  return (data ?? []) as Tracked[];
}

// The group member to show: the one asked for, else the character the
// list is filtered to, else whoever logged it
export function pickPlayer(run: ReviewRun, ...wanted: (string | null | undefined)[]): RunPlayer | null {
  const group = run.data.group.filter((p) => p.name);
  for (const w of [...wanted, run.characters?.name]) {
    const p = group.find((g) => same(g.name, w));
    if (p) return p;
  }
  return group.find((p) => p.isLogger) ?? group[0] ?? null;
}

export const metricFor = (run: RunRow, name: string, cls: string | null): Metric => (roleIn(run, name, cls) === "healer" ? "hps" : "dps");
export const serverOf = (p: { rawName?: string }, ruleset: string | null | undefined): "pvp" | "pve" =>
  low(ruleset) === "pve" || (low(ruleset) !== "pvp" && /-pve-/i.test(p.rawName ?? "")) ? "pve" : "pvp";

function artOf(place: string): string[] {
  const header = dungeonHeaderUrl(place) ?? dungeonHeaderUrl(wholePlace(place));
  // Forever's raids have no picture on Wowhead: the site's own banners
  const own = /barrow/i.test(place) ? "hyjal-roots" : /hyjal/i.test(place) ? "distant-hyjal" : null;
  if (own) return [`url("/profile-banners/${own}.png")`];
  return header ? [`url("${header}")`] : [];
}

type Lists = Map<string, string[] | null>;
async function bossLists(places: Iterable<string>): Promise<Lists> {
  const names = [...new Set(places)];
  const lists = await Promise.all(names.map((n) => instanceBossList(n).catch(() => null)));
  return new Map(names.map((n, i) => [n, lists[i]]));
}

function summarize(r: ReviewRun, lists: Lists, ours: Map<string, Tracked>): Summary & { label: string; missing: string[] } {
  const list = lists.get(r.instance) ?? null;
  const bosses = summarizeBosses(r, list);
  const st = runStatus(r, bosses, list);
  return {
    id: r.id,
    place: r.instance,
    start: r.started_at,
    duration: r.duration_s,
    size: r.data.group.filter((p) => p.name).length,
    killed: st.killed,
    total: st.total,
    wipes: bosses.reduce((n, b) => n + b.wipes, 0),
    status: st.kind,
    ours: r.data.group.flatMap((p) => (p.name && ours.has(low(p.name)) ? [ours.get(low(p.name))!.name] : [])),
    art: [...artOf(r.instance), `url("${instanceArtUrl(wholePlace(r.instance))}")`, "linear-gradient(135deg, #3a2a17, #15110b)"].join(", "),
    label: st.label,
    missing: st.missing,
  };
}

export async function runSummaries(runs: ReviewRun[], tracked: Tracked[]): Promise<Summary[]> {
  const ours = new Map(tracked.map((c) => [low(c.name), c]));
  const lists = await bossLists(runs.map((r) => r.instance));
  return runs.map((r) => {
    const s: Summary & { label?: string; missing?: string[] } = summarize(r, lists, ours);
    delete s.label;
    delete s.missing;
    return s;
  });
}

const spells = (list: RunSpell[] | undefined, max: number): Spell[] =>
  [...(list ?? [])]
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, max)
    .map((s) => ({ id: s.id, name: s.name, ...(s.pet ? { pet: s.pet } : {}), amount: s.amount, hits: s.hits, crits: s.crits, max: s.max }));

function scopeOf(p: RunPlayer | RunBossPlayer | undefined, group: (RunPlayer | RunBossPlayer)[], seconds: number, perBoss: boolean, max: number): Scope {
  const has = !perBoss || !!(p?.damageSpells || p?.healingSpells || p?.takenFrom);
  return {
    seconds,
    damage: p?.damage ?? 0,
    healing: p?.healing ?? 0,
    taken: p?.taken ?? 0,
    damageSpells: has ? spells(p?.damageSpells, max) : null,
    healingSpells: has ? spells(p?.healingSpells, max) : null,
    takenFrom: has ? spells(p?.takenFrom, max) : null,
    group: group.filter((g) => g.name).map((g) => ({ name: g.name, damage: g.damage, healing: g.healing, taken: g.taken })),
  };
}

function critOf(list: RunSpell[] | undefined): number | null {
  const hits = (list ?? []).reduce((n, s) => n + s.hits, 0);
  return hits ? ((list ?? []).reduce((n, s) => n + s.crits, 0) / hits) * 100 : null;
}

const PICK_ORDER: Record<string, number> = { need: 0, greed: 1, de: 2, pass: 3 };
const SLOT_OF = new Map(Object.entries(SLOT_INVENTORY).reverse().flatMap(([slot, types]) => types.map((t) => [t, slot] as const)));

// Every item seen in the run, once: with who got it, the roll behind it and
// the boss it came from. The addon can know someone by first name only, so
// names are matched to the group's.
export function lootOf(addon: Record<string, AddonSession>, group: RunPlayer[]) {
  const merged = mergeSessions(addon);
  const names = group.map((p) => p.name).filter(Boolean);
  const full = (n: string) => {
    const exact = names.find((g) => same(g, n));
    if (exact) return exact;
    const starts = names.filter((g) => low(g).startsWith(`${low(n)} `));
    return starts.length === 1 ? starts[0] : n;
  };
  const got = merged.got.map((g) => ({ ...g, who: full(g.who), used: false }));
  const drops = merged.drops.map((d) => ({ ...d, used: false }));
  const rows: (Omit<Loot, "wanted" | "slot"> & { t: number })[] = [];
  const dropFor = (item: string, t: number) => {
    const d = drops.filter((x) => x.item === item && !x.used && Math.abs(x.t - t) < 900).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    if (d) d.used = true;
    return d;
  };
  for (const r of merged.rolls) {
    const winner = r.winner ? full(r.winner) : null;
    const picks = new Map<string, { pick: string | null; roll: number | null }>();
    for (const [n, pick] of Object.entries(r.picks)) picks.set(full(n), { pick, roll: picks.get(full(n))?.roll ?? null });
    for (const [n, roll] of Object.entries(r.rolls)) picks.set(full(n), { pick: picks.get(full(n))?.pick ?? null, roll });
    const mine = got
      .filter((g) => !g.used && g.item === r.item && (!winner || same(g.who, winner)) && g.t - r.t > -120 && g.t - r.t < 3600)
      .sort((a, b) => Math.abs(a.t - r.t) - Math.abs(b.t - r.t))[0];
    // The same item reported by two addons a moment apart is one item
    if (mine) for (const g of got) if (g.item === mine.item && same(g.who, mine.who) && Math.abs(g.t - mine.t) < 60) g.used = true;
    const d = dropFor(r.item, r.t);
    rows.push({
      key: `r${rows.length}`,
      t: r.t,
      item: r.item,
      id: r.id ?? mine?.id ?? d?.id ?? null,
      q: r.q ?? mine?.q ?? d?.q ?? 1,
      count: mine?.count ?? 1,
      who: winner ?? mine?.who ?? null,
      from: d?.src ?? null,
      roll: {
        winner,
        allPassed: !!r.allPassed,
        rows: [...picks]
          .map(([name, v]) => ({ name, ...v }))
          .sort((a, b) => (PICK_ORDER[a.pick ?? ""] ?? 4) - (PICK_ORDER[b.pick ?? ""] ?? 4) || (b.roll ?? -1) - (a.roll ?? -1)),
        unnamed: r.unnamed ?? [],
      },
    });
  }
  for (const g of got) {
    if (g.used) continue;
    for (const o of got) if (o.item === g.item && same(o.who, g.who) && Math.abs(o.t - g.t) < 60) o.used = true;
    const d = dropFor(g.item, g.t);
    rows.push({ key: `g${rows.length}`, t: g.t, item: g.item, id: g.id, q: g.q, count: g.count ?? 1, who: g.who, from: d?.src ?? null, roll: null });
  }
  for (const d of drops) {
    if (d.used || rows.some((r) => r.item === d.item && Math.abs(r.t - d.t) < 900)) continue;
    rows.push({ key: `d${rows.length}`, t: d.t, item: d.item, id: d.id, q: d.q, count: 1, who: null, from: d.src, roll: null });
  }
  return { rows: rows.sort((a, b) => b.q - a.q || a.t - b.t), players: merged.players };
}

export async function reviewDetail(run: ReviewRun, runs: ReviewRun[], player: RunPlayer, tracked: Tracked[], kind: ListKind = "prebis"): Promise<Detail> {
  const ours = new Map(tracked.map((c) => [low(c.name), c]));
  const group = run.data.group.filter((p) => p.name);
  const mine = ours.get(low(player.name));
  const ids = new Map(group.map((p) => [low(p.name), identify(p)]));
  const classOf = (n: string) => ours.get(low(n))?.class ?? ids.get(low(n))?.cls ?? null;
  const addon = Object.assign({}, ...run.alsoLoggedBy.map((r) => r.data.addon ?? {}), run.data.addon ?? {}) as Record<string, AddonSession>;
  const { roles, levels } = groupRoles(run.data.group, addon, classOf);
  const member = (p: RunPlayer): Member => {
    const cls = classOf(p.name);
    const w = ids.get(low(p.name))!;
    const role = roles.get(low(p.name)) ?? null;
    return {
      name: p.name,
      id: ours.get(low(p.name))?.id ?? null,
      cls,
      spec: w.cls === cls ? w.spec : null,
      role,
      level: levels.get(low(p.name)) ?? ours.get(low(p.name))?.level ?? null,
      damage: p.damage,
      healing: p.healing,
      taken: p.taken,
      dps: Math.round(p.dps),
      hps: Math.round(p.hps),
      deaths: p.deaths,
      interrupts: p.interrupts,
      dispels: p.dispels,
      crit: critOf(role === "healer" ? p.healingSpells : p.damageSpells),
    };
  };
  const cls = classOf(player.name);
  const metric = metricFor(run, player.name, cls);
  const value = metric === "hps" ? "healing" : "damage";
  const pulls = run.data.bosses ?? [];
  const start = Date.parse(run.started_at);

  // The player's other runs in the same role, for records and history
  const theirs = runs.filter((r) => r !== run && r.data.group.some((p) => same(p.name, player.name)) && metricFor(r, player.name, cls) === metric);
  const before = theirs.filter((r) => Date.parse(r.started_at) < start);
  const here = theirs.filter((r) => r.instance === run.instance);
  const [lists, patches] = await Promise.all([bossLists([run.instance]), gameUpdates()]);
  const summary = summarize(run, lists, ours);

  // Every earlier kill of a boss: which was best, which was last
  type Past = { kills: number; wipes: number; best: Mark | null; last: Mark | null; fastest: Mark | null };
  const past = new Map<string, Past>();
  const keyOf = (r: RunRow, name: string) => `${wholePlace(r.instance)}|${bossName(name)}`.toLowerCase();
  for (const r of before) {
    if (wholePlace(r.instance) !== wholePlace(run.instance)) continue;
    for (const b of summarizeBosses(r, lists.get(run.instance))) {
      const k = keyOf(r, b.name);
      const e: Past = past.get(k) ?? { kills: 0, wipes: 0, best: null, last: null, fastest: null };
      past.set(k, e);
      for (const a of b.attempts) {
        const pull = r.data.bosses[a.index];
        const me = pull.players.find((p) => same(p.name, player.name));
        if (!me) continue;
        if (!a.kill) {
          e.wipes++;
          continue;
        }
        e.kills++;
        if (a.duration < 5) continue;
        const mark = (v: number): Mark => ({ value: v, runId: r.id, start: r.started_at });
        const rate = Math.round(me[value] / a.duration);
        if (!e.best || rate > e.best.value) e.best = mark(rate);
        if (!e.last || r.started_at > e.last.start) e.last = mark(rate);
        if (!e.fastest || a.duration < e.fastest.value) e.fastest = mark(a.duration);
      }
    }
  }

  const bosses: Boss[] = summarizeBosses(run, lists.get(run.instance)).map((s) => {
    const attempts: Attempt[] = s.attempts.map((a) => {
      const pull = pulls[a.index];
      const me = pull.players.find((p) => same(p.name, player.name));
      const sum = pull.players.reduce((n, p) => n + p[value], 0);
      return {
        index: a.index,
        n: a.n,
        kill: a.kill,
        fullWipe: a.fullWipe,
        duration: a.duration,
        into: Math.max(0, a.start - start / 1000),
        groupDeaths: a.deaths,
        firstDeath: a.firstDeath,
        rate: me ? Math.round(me[value] / Math.max(1, a.duration)) : null,
        amount: me ? me[value] : null,
        share: me && sum > 0 ? (me[value] / sum) * 100 : null,
        deaths: me?.deaths ?? 0,
      };
    });
    const p = past.get(keyOf(run, s.name));
    return {
      id: s.id,
      name: s.name,
      url: bossUrl(run.instance, s.name),
      image: bossEntry(run.instance, s.name)?.image ?? null,
      killed: s.killed,
      shown: s.shownIndex,
      attempts,
      kills: p?.kills ?? 0,
      wipes: p?.wipes ?? 0,
      best: p?.best ?? null,
      last: p?.last ?? null,
      fastest: p?.fastest ?? null,
    };
  });

  const scopes: Record<number, Scope> = {};
  for (const b of bosses)
    for (const a of b.attempts) {
      const pull = pulls[a.index];
      scopes[a.index] = scopeOf(pull.players.find((p) => same(p.name, player.name)), pull.players, pull.duration, true, 15);
    }
  const whole = scopeOf(player, group, player.active, false, 40);

  // Runs at the same place, newest first, this one among them
  const visit = (r: ReviewRun): Visit => {
    const s = summarize(r, lists, ours);
    const p = r.data.group.find((g) => same(g.name, player.name))!;
    return { id: r.id, start: r.started_at, duration: r.duration_s, rate: Math.round(p[metric]), killed: s.killed, total: s.total, wipes: s.wipes, deaths: p.deaths, status: s.status };
  };
  const visits = [run, ...here].map(visit).sort((a, b) => b.start.localeCompare(a.start));
  const best = [...visits].sort((a, b) => b.rate - a.rate)[0];
  const cleared = visits.filter((v) => v.status === "full").sort((a, b) => a.duration - b.duration)[0];

  // Loot, and the Pre-BiS lists of everyone here who has one
  const hasAddon = Object.keys(addon).length > 0;
  const loot = hasAddon ? lootOf(addon, group) : null;
  const memberIds = group.flatMap((p) => ours.get(low(p.name))?.id ?? []);
  const lootIds = [...new Set((loot?.rows ?? []).flatMap((r) => r.id ?? []))];
  const raid = isRaid(run);
  const users = [...new Set(group.flatMap((p) => ours.get(low(p.name))?.user_id ?? []))];
  // Their last run here in the same role, for the review
  const role = roles.get(low(player.name)) ?? roleIn(run, player.name, cls) ?? "dps";
  const earlier = before
    .filter((r) => wholePlace(r.instance) === wholePlace(run.instance) && roleIn(r, player.name, cls) === role)
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const lastHere = earlier.find((r) => r.instance === run.instance) ?? null;
  const [prebisAnswer, wornAnswer, itemAnswer, reportAnswer, gearAnswer] = await Promise.all([
    listsOf(memberIds, kind).catch((e) => {
      console.error("run lists:", e);
      return new Map<string, TrackedList>();
    }),
    mine ? supabase.from("characters").select("owned:pvp->owned, equipped_gear(item_id)").eq("id", mine.id).maybeSingle() : null,
    lootIds.length ? supabase.from("items").select("id, inventory_type").in("id", lootIds) : null,
    raid ? supabase.from("instance_runs").select("wcl_report").in("id", [run.id, ...run.parts, ...run.alsoLoggedBy.map((r) => r.id)]) : null,
    mine && lastHere
      ? supabase.from("activity_log").select("label, created_at").eq("character_id", mine.id).eq("kind", "epic_gear").gt("created_at", earlier[earlier.length - 1].started_at).lt("created_at", run.started_at).order("created_at", { ascending: false }).limit(60)
      : null,
  ]);
  const wantedRows = [...prebisAnswer].flatMap(([character_id, l]) => l.items.map((i) => ({ ...i, character_id, item_id: i.id })));
  const slotOf = new Map(((itemAnswer?.data ?? []) as { id: number; inventory_type: string | null }[]).map((i) => [i.id, SLOT_OF.get(i.inventory_type ?? "") ?? null]));
  const nameOf = new Map(tracked.map((c) => [c.id, c.name]));
  const lootRows: Loot[] | null =
    loot?.rows.map((r) => ({
      key: r.key,
      item: r.item,
      id: r.id,
      q: r.q,
      count: r.count,
      who: r.who,
      from: r.from,
      roll: r.roll,
      wanted: r.id ? [...new Set(wantedRows.filter((w) => w.item_id === r.id).map((w) => nameOf.get(w.character_id) ?? ""))].filter(Boolean) : [],
      slot: r.id ? slotOf.get(r.id) ?? null : null,
    })) ?? null;

  let prebis: PreBis | null = null;
  const list = mine ? wantedRows.filter((w) => w.character_id === mine.id) : [];
  if (list.length) {
    const kit = wornAnswer?.data as { owned: unknown; equipped_gear: { item_id: number | null }[] | null } | null | undefined;
    const has = new Set([...(kit?.equipped_gear ?? []).map((g) => g.item_id), ...cleanOwned(kit?.owned)]);
    const place = low(wholePlace(run.instance)).replace(/^the /, "");
    const seen = new Set<number>();
    prebis = {
      suggested: !!prebisAnswer.get(mine!.id)?.suggested,
      total: list.length,
      has: list.filter((w) => has.has(w.item_id)).length,
      dropped: (lootRows ?? []).filter((r) => r.id && list.some((w) => w.item_id === r.id)).map((r) => ({ id: r.id!, item: r.item, who: r.who })),
      here: list.flatMap((w) => {
        if (has.has(w.item_id) || seen.has(w.item_id)) return [];
        const src = itemSources(w.item_id);
        // Everything that drops it in this dungeon, whichever half it's in
        const from = [
          ...src.sources.filter((s) => (s.kind === "drop" || s.kind === "object") && low(s.zone).replace(/^the /, "").startsWith(place)).map((s) => s.name),
          ...itemPlaces(w.item_id).filter((x) => wholePlace(x.place) === wholePlace(run.instance)).map((x) => x.boss),
        ];
        const at = sourceHere(run.instance, from);
        const placed = !from.length && low(src.place).replace(/^the /, "").startsWith(place);
        if (!at && !placed) return [];
        seen.add(w.item_id);
        const icon = w.iconName ? wowIconUrl(w.iconName) : iconUrlForFileId(w.icon);
        return [{ id: w.item_id, item: w.name, slot: w.slot, from: at ?? run.instance, color: w.color, icon }];
      }),
    };
  }

  const meters: Detail["meters"] = Object.fromEntries(
    group.map((p) => [p.name, { damage: spells(p.damageSpells, 12), healing: spells(p.healingSpells, 12), taken: spells(p.takenFrom, 12) }])
  );
  const session = loot?.players.find((p) => same(p.name, player.name));
  const epics = ((gearAnswer?.data ?? []) as { label: string; created_at: string }[]).flatMap((g) => {
    const item = g.label.split(" equipped ")[1]?.replace(/ \(\w+\)$/, "");
    return item ? [{ item, at: g.created_at }] : [];
  });
  const progress = progressOf({
    run,
    before: lastHere,
    earlier,
    here: earlier.filter((r) => r.instance === run.instance),
    also: lists.get(run.instance) ?? null,
    player: player.name,
    role,
    metric,
    gear: epics,
    spells,
  });
  const used = [
    ...progress.bosses.flatMap((b) => b.best.spells ?? []),
    ...[whole, ...Object.values(scopes)].flatMap((s) => [...(s.damageSpells ?? []), ...(s.healingSpells ?? []), ...(s.takenFrom ?? [])]),
    ...Object.values(meters).flatMap((m) => [...m.damage, ...m.healing, ...m.taken]),
  ];
  const [icons, itemIcons] = await Promise.all([
    spellIconUrls(used.flatMap((s) => s.id ?? [])),
    itemIconUrls(lootIds),
  ]);
  const fixed: Record<number, string> = Object.fromEntries(icons);
  // Swings and auto shots have no useful id; the page looks them up by name
  for (const s of used) if (s.id && !fixed[s.id]) { const f = fixedSpellIcon(s.name); if (f) fixed[s.id] = f; }

  const kicks = new Map<string, Detail["kicks"][number]>();
  for (const b of pulls)
    for (const k of b.kicks ?? []) {
      const id = `${k.by}|${k.kind}|${k.spell}`;
      const e = kicks.get(id) ?? { by: k.by, kind: k.kind, spell: k.spell ?? "Unknown spell", n: 0 };
      e.n++;
      kicks.set(id, e);
    }

  const specOf = (r: RunRow | null) => {
    const p = r?.data.group.find((g) => same(g.name, player.name));
    return p ? identify(p).spec : null;
  };
  const coach = coachRun({
    run,
    before: lastHere,
    also: lists.get(run.instance) ?? null,
    player,
    role,
    specs: { now: specOf(run), then: specOf(lastHere) },
    metric,
    visits,
    loot: lootRows,
    gear: [...new Set(epics.filter((g) => lastHere && g.at > lastHere.started_at).map((g) => g.item))],
  });

  const { label, missing, ...rest } = summary;
  return {
    ...rest,
    coach,
    progress,
    updates: runUpdates(patches, cls, [...new Set([run.instance, wholePlace(run.instance)])], otherWings(run.instance)),
    kind: raid ? "raids" : "dungeons",
    url: `/character/${run.character_id}/runs/${run.id}`,
    statusLabel: label,
    missing,
    loggedBy: [run, ...run.alsoLoggedBy].flatMap((r) => r.characters?.name ?? []),
    bossSeconds: timeSplit(run).bossTime,
    trashKills: run.kills,
    hero: summary.art,
    focus: { ...member(player), ownerId: mine?.user_id ?? null },
    metric,
    overheal: player.overheal,
    consumables: Object.entries(player.consumables ?? {}).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    bosses,
    whole,
    pulls: scopes,
    icons: fixed,
    itemIcons: Object.fromEntries(itemIcons),
    roster: group.map(member),
    meters,
    deaths: [...(run.data.deaths ?? [])].sort((a, b) => a.t - b.t).slice(0, 200).map((d) => ({ into: Math.max(0, d.t - start / 1000), name: d.name, killer: d.killer, spell: d.spell, boss: d.boss })),
    kicks: [...kicks.values()].sort((a, b) => b.n - a.n).slice(0, 60),
    loot: lootRows,
    rewards: session
      ? {
          runs: session.runs,
          money: session.money,
          xp: session.xp,
          rep: Object.entries(session.rep).filter(([, n]) => n).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
          quests: session.quests.flatMap((q) => q.name ?? []),
        }
      : null,
    list: kind,
    prebis,
    history: {
      visits: visits.slice(0, 20),
      runs: visits.length,
      bossKills: visits.reduce((n, v) => n + v.killed, 0),
      bossWipes: visits.reduce((n, v) => n + v.wipes, 0),
      best: best ? { value: best.rate, runId: best.id, start: best.start } : null,
      fastest: cleared ? { value: cleared.duration, runId: cleared.id, start: cleared.start } : null,
    },
    wcl: raid
      ? { report: ((reportAnswer?.data ?? []) as { wcl_report: string | null }[]).find((r) => r.wcl_report)?.wcl_report ?? null, memberIds: users }
      : null,
  };
}
