import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { marketFor } from "../../lib/goals";
import { getMarket } from "../../lib/marketView";
import { isCraft, MAX_SKILL, planPeople, professionPlan } from "../../lib/professionPlans";
import { WHO_COOKIE } from "../../lib/whoCookie";
import { raidSupplies } from "../../lib/raidSupplies";
import { ago, Empty } from "../auction/ui";
import { listKind } from "../../lib/trackedLists";
import ListToggle from "../ListToggle";
import Profession from "./Profession";
import RaidPlan from "./RaidPlan";

export const metadata: Metadata = { title: "Plans · WoW Forever Tracker" };

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const SELECT = "mt-1 block rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100";

export default async function PlansPage({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const raid = one(q.tab) === "raid";
  return (
    <main className="mx-auto max-w-[1100px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Plans</h1>
      <p className="mt-3 max-w-3xl text-gray-400">The cheapest way to raise a profession, and what to bring to a raid, at today&apos;s auction prices.</p>
      <nav aria-label="Plans" className="mt-4 flex flex-wrap gap-2">
        <Link href="/plans" aria-current={!raid ? "page" : undefined} className={`tab-btn ${!raid ? "tab-btn-active" : ""}`}>Professions</Link>
        <Link href="/plans?tab=raid" aria-current={raid ? "page" : undefined} className={`tab-btn ${raid ? "tab-btn-active" : ""}`}>Raid consumables</Link>
      </nav>
      {raid ? <Raid /> : <Professions q={q} />}
    </main>
  );
}

async function Raid() {
  const m = await getMarket(null);
  if (!m) return <div className="mt-4"><Empty>There are no auction prices right now. Try again in a few minutes.</Empty></div>;
  return <><RaidPlan supplies={await raidSupplies(m)} /><p className="mt-1 text-xs text-gray-500">Prices from {ago(m.snapT)}.</p></>;
}

async function Professions({ q }: { q: Awaited<Search> }) {
  const people = await planPeople();
  // Without a choice, the character picked on the dashboard
  const picked = one(q.who) ?? (await cookies()).get(WHO_COOKIE)?.value;
  const who = people.find((p) => p.id === picked) ?? null;
  const crafts = who?.profs ?? [];
  const prof = crafts.find((p) => p.name === one(q.prof)) ?? crafts.find((p) => isCraft(p.name) && p.skill < MAX_SKILL) ?? crafts[0] ?? null;
  const from = prof?.skill ?? 0;
  const asked = Math.floor(Number(one(q.to)));
  const to = Math.min(MAX_SKILL, asked > from ? asked : MAX_SKILL);
  const kind = await listKind();
  const m = who ? await marketFor(who.faction) : null;
  return (
    <>
      <form className="mt-4 flex flex-wrap items-end gap-3 text-sm text-gray-300">
        <label>Character
          <select key={who?.id ?? "none"} name="who" defaultValue={who?.id ?? ""} className={SELECT} required>
            <option value="" disabled>Choose one</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {who && prof && (
          <label>Raise to
            <input key={`${prof.name}${to}`} name="to" type="number" min={Math.min(MAX_SKILL, from + 1)} max={MAX_SKILL} defaultValue={to} className={`${SELECT} w-24`} />
          </label>
        )}
        {who && prof && <input type="hidden" name="prof" value={prof.name} />}
        <button className="rounded border border-amber-600/70 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/10">Show</button>
        {who && <ListToggle server={kind} refresh className="ml-auto" />}
      </form>
      {who && (
        <nav aria-label="Profession" className="mt-3 flex flex-wrap gap-2">
          {crafts.map((p) => (
            <Link key={p.name} href={`/plans?who=${who.id}&prof=${encodeURIComponent(p.name)}`} aria-current={p === prof ? "true" : undefined} className={`tab-btn ${p === prof ? "tab-btn-active" : ""}`}>
              {p.name} {p.skill}
            </Link>
          ))}
        </nav>
      )}
      {!who || !prof ? null : !isCraft(prof.name) ? (
        <div className="mt-4"><Empty>{prof.name} goes up by gathering, not crafting, so there&apos;s nothing to buy. <Link href="/farming" className="text-amber-300 hover:underline">See which places pay best</Link></Empty></div>
      ) : from >= MAX_SKILL ? (
        <div className="mt-4"><Empty>{who.name} has already finished {prof.name}.</Empty></div>
      ) : !m ? (
        <div className="mt-4"><Empty>There are no auction prices right now. Try again in a few minutes.</Empty></div>
      ) : (
        <><Profession p={await professionPlan(m, who, prof.name, from, to, kind)} kind={kind} who={who} prof={prof.name} from={from} to={to} /><p className="mt-1 text-xs text-gray-500">Prices from {ago(m.snapT)}.</p></>
      )}
    </>
  );
}
