// Looks for dungeon/raid runs the site would show twice (2026-12-23, "how
// can we do a check to make sure we dont accidently duplicate runs"). Puts
// every stored run through the site's own matching (lib/runs.ts), then lists
// any two still-separate runs at one place, with a player in common, whose
// times overlap. Reads only.
//
//   npx tsx scripts/check-duplicate-runs.mts     (exit code 2 = duplicates)
//
// npm run release runs it first and stops on duplicates.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { joinSplitRuns, mergeSameRuns, type RunRow } from "../lib/runs";
import { wholePlace } from "../lib/instanceWings";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

type Stored = Omit<RunRow, "data"> & { characters: { name: string } | null; bosses: RunRow["data"]["bosses"] | null; group: RunRow["data"]["group"] | null };
type Shown = RunRow & { characters: { name: string } | null; alsoLoggedBy: RunRow[] };

const COLS = "id, character_id, instance, instance_id, kind, started_at, ended_at, duration_s, bosses_killed, deaths, characters(name), bosses:data->bosses, group:data->group";
const PAGE = 15; // the database cuts off bigger reads
const { count, error } = await db.from("instance_runs").select("id", { count: "exact", head: true });
if (error || count == null) throw new Error(error?.message ?? "no count");
const pages: Stored[][] = [];
// A page the database cut off is asked for again; one that never loads stops
// the check, so runs are never passed without being looked at
async function page(from: number): Promise<Stored[]> {
  for (let n = 1; ; n++) {
    const r = await db.from("instance_runs").select(COLS).order("id").range(from, from + PAGE - 1);
    if (!r.error) return r.data as unknown as Stored[];
    if (n === 4) throw new Error(r.error.message);
    await new Promise((ok) => setTimeout(ok, 1000 * n));
  }
}
const starts = Array.from({ length: Math.ceil(count / PAGE) }, (_, i) => i * PAGE);
for (let i = 0; i < starts.length; i += 3) {
  pages.push(...(await Promise.all(starts.slice(i, i + 3).map(page))));
}
const rows = pages.flat().map(({ bosses, group, ...r }) => ({ ...r, data: { bosses: bosses ?? [], group: group ?? [], deaths: [] } }) as unknown as RunRow);
const shown = mergeSameRuns(joinSplitRuns(rows)) as unknown as Shown[];
console.log(`${rows.length} stored logs, ${shown.length} runs shown, ${shown.filter((r) => r.alsoLoggedBy.length).length} logged more than once and combined`);

const names = (r: RunRow) => new Set(r.data.group.map((p) => p.name?.toLowerCase()).filter(Boolean));
const line = (r: Shown) => `${r.characters?.name}, ${r.started_at.slice(0, 16)} to ${r.ended_at.slice(11, 16)} UTC, ${r.bosses_killed} kills, ${names(r).size} players`;
let duplicates = 0;
for (const [i, a] of shown.entries()) {
  for (const b of shown.slice(i + 1)) {
    if (wholePlace(a.instance) !== wholePlace(b.instance)) continue;
    const minutes = (Math.min(Date.parse(a.ended_at), Date.parse(b.ended_at)) - Math.max(Date.parse(a.started_at), Date.parse(b.started_at))) / 60000;
    const [inA, inB] = [names(a), names(b)];
    const shared = [...inA].filter((n) => inB.has(n)).length;
    if (minutes < 1 || !shared) continue;
    // Few in common: one log holding two runs back to back, not a copy
    const copy = shared * 2 > Math.max(inA.size, inB.size);
    if (copy) duplicates++;
    console.log(`${copy ? "DUPLICATE" : "Look at"}: ${a.instance}, ${Math.round(minutes)} min overlap, ${shared} players in common\n  ${line(a)}\n  ${line(b)}`);
  }
}
console.log(duplicates ? `${duplicates} duplicate(s)` : "No duplicates");
process.exit(duplicates ? 2 : 0);
