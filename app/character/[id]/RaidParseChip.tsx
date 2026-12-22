import Link from "next/link";
import { allRaids, wclColor, wclConfigured, wclRankings } from "../../../lib/warcraftLogs";

// "Average raid parse" beside the name (2026-12-22, "add an average parse
// across all raids for website characters"). Shows nothing without a ranked
// kill or when Warcraft Logs can't answer. Healers are scored on healing.
export default async function RaidParseChip({ id, name, ruleset, role }: { id: string; name: string; ruleset: string | null; role: string | null }) {
  if (!wclConfigured()) return null;
  const metric = role === "Healer" ? "hps" : "dps";
  const ranks = await wclRankings([{ name, ruleset }], metric);
  const all = allRaids(ranks?.get(name.toLowerCase()));
  if (all?.best == null) return null;
  return (
    <Link
      href={`/character/${id}/runs?tab=raids&metric=${metric}`}
      className="chip hover:underline"
      title={`Best Warcraft Logs ${metric === "hps" ? "healing" : "damage"} parse on each boss, averaged over ${all.bosses} ${all.bosses === 1 ? "boss" : "bosses"} in every raid`}
    >
      Average raid parse <b style={{ color: wclColor(all.best) }}>{all.best.toFixed(1)}</b>
    </Link>
  );
}
