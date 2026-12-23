// Server-only. Loads what a player's statistics gained over a period.
// Every change is kept with its time (lib/statHistory.ts). The whole
// history is read once per sync, not per visit: the cache goes by the
// newest change and how many there are.

import "server-only";
import { historyOf, periodOf, type HistoryRow } from "./statPeriodRules";
import type { PeriodKey, StatPeriod } from "./statPeriodTypes";
import { stableCache } from "./stableCache";
import { supabaseAdmin } from "./supabaseAdmin";

const TABLE = "character_statistic_history";

const load = stableCache(
  "stat-periods-1",
  async (ids: string[], _version: string) => {
    const page = async (i: number) => {
      const { data, error } = await supabaseAdmin
        .from(TABLE)
        .select("character_id, stat_id, category, name, value, previous_value, is_baseline, changed_at")
        .in("character_id", ids)
        .order("changed_at")
        .order("id")
        .range(i, i + 999);
      if (error) throw new Error(error.message); // not cached
      return data as HistoryRow[];
    };
    const count = Number(_version.split("|")[0]);
    const pages = await Promise.all(Array.from({ length: Math.max(1, Math.ceil(count / 1000)) }, (_, i) => page(i * 1000)));
    return historyOf(pages.flat());
  },
  7 * 86400
);

const nothing = { since: null, from: null, until: null, who: null, compared: false, rows: [] };

// null when there's no such account or character
export async function statPeriod(user: string, character: string | null, key: PeriodKey, viewer: string | null): Promise<StatPeriod | null> {
  const [profile, chars] = await Promise.all([
    supabaseAdmin.from("profiles").select("profile_visibility, show_activity").eq("id", user).maybeSingle(),
    supabaseAdmin.from("characters").select("id, name, include_in_statistics").eq("user_id", user).eq("hidden", false),
  ]);
  if (profile.error || chars.error) throw new Error((profile.error ?? chars.error)!.message);
  if (!profile.data) return null;
  const all = chars.data as { id: string; name: string; include_in_statistics: boolean | null }[];
  if (character && !all.some((c) => c.id === character)) return null;

  const owner = viewer === user;
  if (!owner && (profile.data.profile_visibility === "private" || profile.data.show_activity === false)) return { hidden: true, owner, ...nothing };

  const ids = (character ? [character] : all.filter((c) => c.include_in_statistics !== false).map((c) => c.id)).sort();
  if (!ids.length) return { hidden: false, owner, ...nothing };

  const { data, count, error } = await supabaseAdmin.from(TABLE).select("changed_at", { count: "exact" }).in("character_id", ids).order("changed_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  if (!count) return { hidden: false, owner, ...nothing };
  const history = await load(ids, `${count}|${data![0].changed_at}`);
  const view = periodOf(history, ids, key, Math.floor(Date.now() / 1000), Object.fromEntries(all.map((c) => [c.id, c.name])));
  // Gold is only for the player whose it is
  return { hidden: false, owner, ...view, rows: owner ? view.rows : view.rows.filter((r) => !r.money) };
}
