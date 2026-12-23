import type { Depth, Verdict } from "../../../lib/undercut";
import { Money } from "../ui";

const LABEL: Record<Verdict, { text: string; cls: string }> = {
  wait: { text: "Slightly undercut", cls: "border-amber-500/50 text-amber-300" },
  behind: { text: "Well behind", cls: "border-red-500/50 text-red-300" },
  slow: { text: "Undercut, rarely sells", cls: "border-red-500/50 text-red-300" },
  costly: { text: "Undercut, not worth relisting", cls: "border-neutral-500/60 text-gray-300" },
  vendor: { text: "Undercut, not worth relisting", cls: "border-neutral-500/60 text-gray-300" },
  unsure: { text: "Undercut", cls: "border-amber-500/50 text-amber-300" },
};
const n = (x: number) => (x >= 10 ? Math.round(x).toLocaleString("en-US") : String(Math.max(0.1, Math.round(x * 10) / 10)));
const span = (hours: number) => (hours < 1 ? "under an hour" : hours < 36 ? `about ${Math.round(hours)} h` : `about ${Math.round(hours / 24)} days`);

function Why({ d }: { d: Depth }) {
  const sells = d.perDay > 0 ? `Up to ${n(d.perDay)} sell a day` : "None seen selling";
  if (d.verdict === "wait") return <>{sells}, so those will probably sell before yours runs out. It&apos;s worth waiting.</>;
  if (d.verdict === "vendor") return <>At the cheapest price you&apos;d get <Money c={d.relist} />, and a vendor pays at least that.</>;
  if (d.verdict === "costly") return <>Relisting would lose about <Money c={d.cost ?? 0} />, as much as it could gain.</>;
  if (d.verdict === "slow") return <>{sells}, so a lower price may not help.</>;
  const cost = d.cost ? <>Relisting would lose about <Money c={d.cost} /> and bring in <Money c={d.relist} /> at that price.</> : <>Relisting loses the deposit and would bring in <Money c={d.relist} /> at that price.</>;
  if (d.verdict === "unsure") return <>Not enough known to say if yours will still sell. {cost}</>;
  return <>{sells}, so clearing those could take {span((d.daysToClear ?? 0) * 24)}. {cost}</>;
}

// How far behind one of your auctions is, and what relisting would mean
export default function UndercutDepth({ d }: { d: Depth }) {
  return (
    <div className="max-w-sm">
      <span className={`rounded border px-1.5 py-0.5 text-xs ${LABEL[d.verdict].cls}`}>{LABEL[d.verdict].text}</span>
      <p className="mt-1 text-xs text-gray-300">
        {d.more ? "At least " : ""}{d.qty.toLocaleString("en-US")} cheaper in {d.auctions.toLocaleString("en-US")} auction{d.auctions === 1 ? "" : "s"}, by up to <Money c={d.gap} /> each ({d.gapPct < 0.1 ? "under 0.1" : d.gapPct}%)
        {d.hoursLeft !== null && ` · ${span(d.hoursLeft)} left`}
      </p>
      <p className="mt-0.5 text-xs text-gray-400"><Why d={d} /></p>
    </div>
  );
}
