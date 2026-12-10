import Link from "next/link";
import LocalTime from "../LocalTime";
import GameIcon from "../GameIcon";
import AutoSubmitSelect from "./AutoSubmitSelect";
import { classIcon, wowIconUrl } from "../../lib/icons";
import { instanceArtUrl } from "../../lib/instanceArt";
import { RUN_CLASS_COLORS } from "../../lib/runs";
import { RAID_ZONES, WCL_URL, wclConfigured } from "../../lib/warcraftLogs";
import { WCL_CLASSES, bossRankings, raidBoard, specIcon, type AllStar, type Ranking, type RaidFilters, type Role } from "../../lib/wclRaids";

// Everyone's raid rankings, laid out like a Warcraft Logs zone page
// (2026-12-10, "replicate the warcraftlogs page ... filters, each raid
// with the breakdown of top 10 dps, tanks, healers, each boss with
// rankings"): raid tabs, a filter bar, All Stars for DPS / tanks /
// healers, then every boss's top 10. ?boss= opens one boss's top 100,
// and each player there opens to their gear and the kill.
// Data: lib/wclRaids.ts (Warcraft Logs Forever, cached an hour).

export type RaidParams = { zone?: string; boss?: string; role?: string; cls?: string; region?: string; ruleset?: string };

const ROLES: [Role, string][] = [
  ["dps", "Damage"],
  ["healers", "Healing"],
  ["tanks", "Tanks"],
];
const UNIT: Record<Role, string> = { dps: "DPS", healers: "HPS", tanks: "DPS" };
const QUALITY: Record<string, string> = {
  poor: "#9d9d9d",
  common: "#ffffff",
  uncommon: "#1eff00",
  rare: "#0070dd",
  epic: "#a335ee",
  legendary: "#ff8000",
  artifact: "#e6cc80",
};
const SLOT_NAMES = ["Head", "Neck", "Shoulders", "Shirt", "Chest", "Waist", "Legs", "Feet", "Wrists", "Hands", "Ring", "Ring", "Trinket", "Trinket", "Back", "Main Hand", "Off Hand", "Ranged / Relic", "Tabard"];

const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const color = (cls: string) => RUN_CLASS_COLORS[cls] ?? "#fff";

function SpecIcon({ cls, spec, size = 22 }: { cls: string; spec: string; size?: number }) {
  const icon = specIcon(cls, spec);
  return <GameIcon src={icon ? wowIconUrl(icon) : null} name={classIcon(cls)} label={`${spec} ${cls}`} size={size} />;
}

function Where({ r }: { r: { server: string; region: string; guild?: string | null } }) {
  return (
    <span className="truncate text-[11px] text-gray-400">
      {r.guild ? <span className="text-blue-300">{r.guild}</span> : null}
      {r.guild ? " - " : ""}
      {r.server} ({r.region})
    </span>
  );
}

function Panel({ title, children, footer }: { title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded border border-neutral-700 bg-neutral-900">
      <h3 className="border-b border-neutral-700 bg-gradient-to-b from-neutral-800 to-neutral-900 px-3 py-2 font-semibold">{title}</h3>
      {children}
      {footer ? <div className="border-t border-neutral-700 py-2 text-center text-xs">{footer}</div> : null}
    </section>
  );
}

function StarList({ title, list }: { title: string; list: AllStar[] }) {
  return (
    <Panel title={title}>
      {list.length === 0 ? (
        <p className="p-3 text-sm text-gray-500">No ranked kills yet.</p>
      ) : (
        <ol className="text-sm">
          {list.slice(0, 10).map((a, i) => (
            <li key={`${a.name}|${a.region}|${a.server}`} className="flex items-center gap-2 border-t border-neutral-800 px-2 py-1 odd:bg-black/20">
              <span className="w-5 text-right text-xs tabular-nums text-gray-400">{i + 1}</span>
              <SpecIcon cls={a.cls} spec={a.spec} />
              <span className="min-w-0 flex-1 truncate font-medium" style={{ color: color(a.cls) }}>
                {a.name}
              </span>
              <Where r={a} />
              <span className="w-16 text-right tabular-nums text-lime-300" title={`${a.bosses} boss${a.bosses === 1 ? "" : "es"}`}>
                {a.points.toFixed(2)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function reportUrl(r: Ranking) {
  return `${WCL_URL}/reports/${r.reportCode}#fight=${r.fightId}`;
}

export default async function RaidZoneBoard({ sp, base }: { sp: RaidParams; base: string }) {
  const zone = RAID_ZONES.find((z) => z.id === Number(sp.zone)) ?? RAID_ZONES[0];
  const role: Role = ROLES.some(([r]) => r === sp.role) ? (sp.role as Role) : "dps";
  const f: RaidFilters = { cls: sp.cls || null, region: sp.region || null, ruleset: sp.ruleset || null };
  const bossId = Number(sp.boss) || null;
  const href = (p: Partial<RaidParams>) => {
    const q = new URLSearchParams();
    const all = { zone: String(zone.id), role, cls: sp.cls, region: sp.region, ruleset: sp.ruleset, boss: sp.boss, ...p };
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    return `${base}&${q.toString()}`;
  };

  if (!wclConfigured()) return null;
  const board = await raidBoard(zone.id, f);
  const detail = bossId && board?.bosses.some((b) => b.id === bossId) ? await bossRankings(bossId, role, f) : null;

  return (
    <section className="mt-4 space-y-3">
      {/* Raid header and tabs */}
      <div className="flex flex-wrap items-center gap-3 rounded border border-neutral-700 bg-gradient-to-r from-[#0b1622] to-neutral-900 p-3">
        <div
          className="h-14 w-14 shrink-0 rounded border border-neutral-600 bg-cover bg-center"
          style={{ backgroundImage: `url("${instanceArtUrl(zone.name)}"), linear-gradient(135deg, #3a2a17, #15110b)` }}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold">{zone.name}</h2>
          <p className="text-xs text-gray-400">
            Raid zone - rankings from{" "}
            <a href={`${WCL_URL}/zone/rankings/${zone.id}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
              Warcraft Logs Forever
            </a>
            , updated hourly
          </p>
        </div>
        <nav className="flex flex-wrap gap-1 text-sm">
          {RAID_ZONES.map((z) => (
            <Link
              key={z.id}
              href={href({ zone: String(z.id), boss: undefined })}
              className={`rounded border px-3 py-1 ${z.id === zone.id ? "border-amber-500 bg-amber-900/40 text-amber-200" : "border-neutral-600 text-gray-300 hover:bg-neutral-700"}`}
            >
              {z.name}
            </Link>
          ))}
        </nav>
      </div>

      {/* Filter bar */}
      <form action="/runs" className="flex flex-wrap items-center gap-2 rounded border border-neutral-700 bg-neutral-900 px-3 py-2">
        <input type="hidden" name="tab" value="raids" />
        <input type="hidden" name="zone" value={zone.id} />
        <AutoSubmitSelect name="role" label="Metric" value={role} options={ROLES} />
        <AutoSubmitSelect
          name="boss"
          label="Boss"
          value={bossId ? String(bossId) : ""}
          options={[["", "All Bosses"], ...(board?.bosses ?? []).map((b) => [String(b.id), b.name] as [string, string])]}
        />
        <AutoSubmitSelect name="region" label="Region" value={sp.region ?? ""} options={[["", "All Regions"], ...(board?.regions ?? []).map((r) => [r, r] as [string, string])]} />
        <AutoSubmitSelect name="cls" label="Class" value={sp.cls ?? ""} options={[["", "All Classes"], ...WCL_CLASSES.map((c) => [c, c] as [string, string])]} />
        <AutoSubmitSelect
          name="ruleset"
          label="Ruleset"
          value={sp.ruleset ?? ""}
          options={[["", "All Rulesets"], ...(board?.rulesets ?? []).map((r) => [r, r] as [string, string])]}
        />
        <noscript>
          <button className="rounded border border-neutral-600 px-2 py-1 text-xs">Apply</button>
        </noscript>
        {sp.cls || sp.region || sp.ruleset ? (
          <Link href={href({ cls: undefined, region: undefined, ruleset: undefined })} className="ml-auto text-xs text-blue-400 hover:underline">
            Clear filters
          </Link>
        ) : null}
      </form>
      {sp.region || sp.ruleset ? (
        <p className="text-xs text-gray-500">Region and ruleset filters work on each boss&apos;s overall top 100 (Warcraft Logs can&apos;t filter Forever by them).</p>
      ) : null}

      {!board ? (
        <p className="rounded bg-neutral-800 p-4 text-sm text-gray-400">Warcraft Logs can&apos;t be reached right now.</p>
      ) : detail ? (
        // One boss: the full top 100, each player opening to their gear
        <Panel
          title={
            <span className="flex items-center justify-between gap-2">
              <span>
                {detail.name} <span className="text-sm font-normal text-gray-400">- {ROLES.find(([r]) => r === role)![1]}</span>
              </span>
              <Link href={href({ boss: undefined })} className="text-xs font-normal text-blue-400 hover:underline">
                All bosses
              </Link>
            </span>
          }
          footer={
            <a href={`${WCL_URL}/zone/rankings/${zone.id}#boss=${bossId}`} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
              More on Warcraft Logs
            </a>
          }
        >
          <div className="grid grid-cols-[2.5rem_1fr_5.5rem_4.5rem_4rem] gap-2 border-b border-neutral-700 px-2 py-1 text-[11px] uppercase text-gray-400 md:grid-cols-[2.5rem_1fr_14rem_6rem_5rem_4.5rem]">
            <span className="text-right">Rank</span>
            <span>Name</span>
            <span className="hidden md:block">Guild / Ruleset</span>
            <span className="text-right">{UNIT[role]}</span>
            <span className="text-right">Date</span>
            <span className="text-right">Duration</span>
          </div>
          {detail.list.length === 0 ? (
            <p className="p-3 text-sm text-gray-500">No ranked kills match these filters.</p>
          ) : (
            detail.list.map((r) => (
              <details key={`${r.reportCode}-${r.fightId}-${r.name}`} className="group border-b border-neutral-800 odd:bg-black/20">
                <summary className="grid cursor-pointer list-none grid-cols-[2.5rem_1fr_5.5rem_4.5rem_4rem] items-center gap-2 px-2 py-1 text-sm hover:bg-white/5 md:grid-cols-[2.5rem_1fr_14rem_6rem_5rem_4.5rem]">
                  <span className="text-right tabular-nums text-gray-400">{r.rank}</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <SpecIcon cls={r.cls} spec={r.spec} />
                    <span className="truncate font-medium" style={{ color: color(r.cls) }}>
                      {r.name}
                    </span>
                    <span className="text-xs text-gray-500 transition group-open:rotate-180">▾</span>
                  </span>
                  <span className="hidden min-w-0 md:block">
                    <Where r={r} />
                  </span>
                  <span className="text-right tabular-nums text-lime-300">{fmt(r.amount)}</span>
                  <span className="text-right text-xs text-gray-300">
                    <LocalTime iso={new Date(r.startTime).toISOString()} opts={{ month: "short", day: "numeric" }} />
                  </span>
                  <span className="text-right tabular-nums text-xs text-gray-300">{mmss(r.duration)}</span>
                </summary>
                <div className="grid gap-4 px-4 pb-3 pt-1 md:grid-cols-[1fr_20rem]">
                  <div className="text-sm text-gray-300">
                    <p>
                      <span className="font-semibold" style={{ color: color(r.cls) }}>
                        {r.spec} {r.cls}
                      </span>{" "}
                      <span className="text-gray-500">-</span> <Where r={r} />
                    </p>
                    <p className="mt-1">
                      {fmt(r.amount)} {UNIT[role]} over {mmss(r.duration)} on{" "}
                      <LocalTime iso={new Date(r.startTime).toISOString()} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />
                    </p>
                    <a href={reportUrl(r)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-blue-400 hover:underline">
                      Open the log on Warcraft Logs
                    </a>
                  </div>
                  <div>
                    <h4 className="mb-1 text-lg font-semibold">Gear</h4>
                    {r.gear?.length ? (
                      <ul className="space-y-0.5 text-[13px]">
                        {r.gear.map((g) => (
                          <li key={`${g.slot}-${g.id}`} className="flex items-center gap-2">
                            <GameIcon src={g.icon ? wowIconUrl(g.icon) : null} label={SLOT_NAMES[g.slot] ?? "Item"} size={18} />
                            <a
                              href={`https://www.wowhead.com/forever/item=${g.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="truncate hover:underline"
                              style={{ color: QUALITY[g.quality] ?? "#fff" }}
                            >
                              {g.name}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500">No gear in this log.</p>
                    )}
                  </div>
                </div>
              </details>
            ))
          )}
        </Panel>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <StarList title="All Stars (DPS)" list={board.allStars.dps} />
            <StarList title="All Stars (Tanks)" list={board.allStars.tanks} />
            <StarList title="All Stars (Healers)" list={board.allStars.healers} />
          </div>
          <p className="text-xs text-gray-500">
            All Stars scored like Warcraft Logs&apos;: the best of each spec on a boss gets 120, everyone else of that spec a share by their
            amount, added up over the bosses. Worked out from each boss&apos;s top 100.
          </p>
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {board.bosses.map((b) => {
              const list = b[role];
              return (
                <Panel
                  key={b.id}
                  title={b.name}
                  footer={
                    <Link href={href({ boss: String(b.id) })} className="text-blue-400 hover:underline">
                      View more...
                    </Link>
                  }
                >
                  {list.length === 0 ? (
                    <p className="p-3 text-sm text-gray-500">No ranked kills yet.</p>
                  ) : (
                    <ol className="text-sm">
                      {list.slice(0, 10).map((r) => (
                        <li key={`${r.reportCode}-${r.fightId}-${r.name}`} className="flex items-center gap-2 border-t border-neutral-800 px-2 py-1 odd:bg-black/20">
                          <span className="w-5 text-right text-xs tabular-nums text-gray-400">{r.rank}</span>
                          <SpecIcon cls={r.cls} spec={r.spec} />
                          <span className="min-w-0 flex-1 truncate font-medium" style={{ color: color(r.cls) }}>
                            {r.name}
                          </span>
                          <span className="hidden sm:inline">
                            <Where r={r} />
                          </span>
                          <a href={reportUrl(r)} target="_blank" rel="noreferrer" className="w-16 text-right tabular-nums text-lime-300 hover:underline" title={`${mmss(r.duration)} kill`}>
                            {fmt(r.amount)}
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
