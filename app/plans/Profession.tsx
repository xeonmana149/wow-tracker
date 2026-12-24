import Link from "next/link";
import { LIST_NAME, type ListKind } from "../../lib/bisSlots";
import { type PlanPerson, type ProfessionPlan } from "../../lib/professionPlans";
import { ItemLink, Money, Panel, perDayText } from "../auction/ui";
import AddList from "./AddList";

const HOW = { known: "You know this", trainer: "A trainer should teach this", plan: "Needs a recipe" };

export default function Profession({ p, who, prof, from, to, kind }: { p: ProfessionPlan; kind: ListKind; who: PlanPerson; prof: string; from: number; to: number }) {
  const reach = p.stuck ?? to;
  const recipes = [...new Map(p.steps.flatMap((s) => (s.buy ? [[s.buy.item.id, s.buy] as const] : []))).values()];
  return (
    <div className="mt-4 space-y-4">
      {p.stuck !== null && (
        <p className="rounded border border-amber-500/40 p-3 text-sm text-amber-200">
          {p.stuck === from ? "Nothing" : `After ${p.stuck}, nothing`} {who.name} knows, a trainer should teach or the auction house sells gives {prof} points with materials that are for sale now. A recipe from a vendor, drop or quest could still work.
        </p>
      )}
      {p.steps.length > 0 && (
        <Panel>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{prof} {from} to {reach}</h2>
            <AddList name={`${prof} ${from} to ${reach}`} items={[...p.steps.map((s) => ({ kind: "recipe" as const, id: s.recipe.id, n: s.crafts })), ...recipes.map((x) => ({ kind: "item" as const, id: x.item.id, n: 1 }))]} />
          </div>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-gray-400">Materials to buy</dt><dd className="text-lg font-bold"><Money c={p.materials} /></dd></div>
            <div><dt className="text-gray-400">Recipes to buy</dt><dd className="text-lg font-bold">{p.recipes ? <Money c={p.recipes} /> : "None"}</dd></div>
            <div><dt className="text-gray-400">Back from a vendor</dt><dd className="text-lg font-bold"><Money c={p.vendorBack} /></dd></div>
            <div><dt className="text-gray-400">Cost after that</dt><dd className="text-lg font-bold"><Money c={p.materials + p.recipes - p.vendorBack} /></dd></div>
          </dl>
          {p.recipes > 0 && (
            <p className="mt-2 text-sm text-gray-300">
              {p.alone.reach < reach ? <>Without buying recipes, {who.name} would get stuck at {p.alone.reach}.</> : <>Without buying recipes it would cost about <Money c={p.alone.cost} />.</>} A vendor or friend may have them cheaper.
            </p>
          )}
          {p.short.length > 0 && <p className="mt-2 text-sm text-amber-300">Not enough for sale, so the real cost is higher: {p.short.join(", ")}.</p>}
          {p.rawValue > 0 && <p className="mt-2 text-sm text-gray-300">Already have the materials? Selling them raw would bring in about <Money c={p.rawValue} /> instead.</p>}
          {p.ranks.length > 0 && <p className="mt-2 text-sm text-gray-300">Going past {p.ranks.join(", ").replace(/, (\d+)$/, " and $1")} needs the next rank from a trainer, if {who.name} hasn&apos;t learned it.</p>}
          <ol className="mt-3">
            {p.steps.map((s) => (
              <li key={`${s.from}-${s.recipe.id}`} className="flex flex-wrap gap-x-4 gap-y-1 border-t border-neutral-800 py-2">
                <span className="w-24 shrink-0 font-semibold text-amber-200">{s.from} → {s.to}</span>
                <div className="min-w-0 flex-1 basis-52">
                  {s.item ? <ItemLink row={s.item} size={24} /> : <span className="font-semibold">{s.recipe.name}</span>}
                  <p className="text-xs text-gray-400">Make about {s.crafts} · {s.buy ? <>Buy <Link href={`/auction/item/${s.buy.item.id}`} className="text-amber-300 hover:underline">{s.buy.item.name}</Link> (<Money c={s.buy.price} />)</> : HOW[s.how]}</p>
                </div>
                <p className="flex-1 basis-60 text-sm text-gray-300">
                  {s.needs.map((n, i) => (
                    <span key={n.item.id}>{i > 0 && ", "}{n.qty.toLocaleString("en-US")} <Link href={`/auction/item/${n.item.id}`} className="hover:underline" style={{ color: n.item.color }}>{n.item.name}</Link></span>
                  ))}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {p.resale.length > 0 && (
        <Panel>
          <h2 className="text-lg font-bold">Worth trying to sell</h2>
          <p className="text-sm text-gray-400">These have been selling, so some may bring back more than a vendor. Not counted in the cost above, because selling a pile at once pushes the price down.</p>
          <ul className="mt-1 text-sm">
            {p.resale.map((r) => (
              <li key={r.item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-800 py-2">
                <ItemLink row={r.item} size={24} />
                <span className="text-gray-300">you&apos;d have {Math.round(r.made)}, about <Money c={r.each} /> each after the cut, up to {perDayText(r.perDay)} sell a day</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {p.goals.length > 0 && (
        <Panel>
          <h2 className="text-lg font-bold">On {who.name}&apos;s {LIST_NAME[kind]} list</h2>
          <ul className="mt-1 text-sm text-gray-300">
            {p.goals.map((g) => (
              <li key={g.id} className="border-t border-neutral-800 py-2">
                <Link href={`/auction/item/${g.id}`} className="font-semibold text-amber-200 hover:underline">{g.name}</Link>{" "}
                {g.needs > 0 && `needs ${prof} ${g.needs}. `}
                {g.known ? `${who.name} knows the recipe.` : g.from === 2 ? `${who.name} still needs the recipe.` : `${who.name} hasn't learned it.`}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <p className="text-xs text-gray-500">
        The cheapest recipe for each point, from what {who.name} knows, what trainers should teach, and up to eight recipes for sale. Orange recipes always give a point; yellow and green are counted as about 3 in 4 and 1 in 4, which are estimates.
        {p.unpriced > 0 && ` ${p.unpriced} recipe${p.unpriced === 1 ? " was" : "s were"} left out because the materials aren't all for sale.`} Skill and recipes are from {who.name}&apos;s last sync.
      </p>
    </div>
  );
}
