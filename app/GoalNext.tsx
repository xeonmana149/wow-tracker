import Link from "next/link";
import AddToList from "./auction/AddToList";
import { Money } from "./auction/ui";
import type { Purse } from "../lib/currencies";
import type { GoalAction } from "../lib/goalTypes";
import CurrencyCost from "./CurrencyCost";
import { Chance } from "./SourceMark";

const pct = (c: number) => `${c >= 10 ? Math.round(c) : +c.toFixed(1)}%`;

export const plannerHref = (place: string) => `/planner?place=${encodeURIComponent(place)}`;

// The next step for an item somebody still needs: who can craft it and what
// that costs against buying, or where it drops (lib/goals.ts). `buy` also
// says the listed price, for places that don't show it already.
export default function GoalNext({ action, buy = false, purse }: { action: GoalAction; buy?: boolean; purse?: Purse | null }) {
  const { craft, at } = action;
  // The Pre-BiS card names the vendor itself
  const vendor = buy ? action.vendor : null;
  const saves = craft?.cost != null && action.buy ? action.buy - craft.cost : null;
  const nothing = !craft && !at && !vendor && !(buy && action.buy);
  if (nothing) return buy ? <p className="text-xs text-gray-500">No known way to get this yet.</p> : null;
  return (
    <div className="flex flex-col gap-1 text-xs text-gray-300">
      {vendor ? (
        <p className="flex flex-wrap items-center gap-1">
          <span className="font-semibold text-emerald-300">
            Sold by {vendor.name} in {vendor.zone}
          </span>
          <span className="inline-flex flex-wrap items-center gap-1 text-gray-400">
            for {vendor.tokens && <CurrencyCost price={vendor.tokens} purse={purse} />}
            {vendor.tokens && vendor.copper ? "and" : null} {vendor.copper ? <Money c={vendor.copper} /> : null}
          </span>
        </p>
      ) : null}
      {at ? (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <Link href={at.guide} className="font-semibold text-amber-200 hover:underline">
            {at.place}
          </Link>
          <span className="text-gray-400">
            {at.boss ?? `quest: ${at.quest}`}
            {at.chance ? (
              <> · <Chance text={pct(at.chance)} forever={at.forever} /></>
            ) : null}
            {at.kills !== null ? ` · ${at.kills} ${at.kills === 1 ? "kill" : "kills"} logged` : ""}
          </span>
          <Link href={plannerHref(at.place)} className="rounded border border-neutral-600 px-2 py-0.5 hover:border-amber-500/60 hover:text-amber-200">
            Plan a run
          </Link>
        </p>
      ) : null}
      {craft ? (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span>
            {craft.crafters.length ? (
              <span className="font-semibold text-emerald-300">
                {craft.crafters
                  .slice(0, 2)
                  .map((c) => c.character + (c.owner ? ` (${c.owner})` : ""))
                  .join(", ")}{" "}
                can craft it
              </span>
            ) : craft.bop ? (
              `Binds when made: needs your own ${craft.prof}`
            ) : (
              `${craft.prof} makes it, but nobody here knows the recipe`
            )}
          </span>
          {craft.cost !== null ? (
            <span className="inline-flex flex-wrap items-center gap-1 text-gray-400">
              Materials <Money c={craft.cost} />
              {saves !== null ? (
                saves > 0 ? (
                  <>
                    , <Money c={saves} /> cheaper than buying
                  </>
                ) : (
                  <>
                    , <Money c={-saves} /> dearer than buying
                  </>
                )
              ) : null}
            </span>
          ) : (
            <span className="text-amber-300/90">
              Not enough listed: {craft.short.slice(0, 2).map((s) => `${s.need - s.got} more ${s.name}`).join(", ")}
              {craft.short.length > 2 ? ` and ${craft.short.length - 2} other` : ""}
            </span>
          )}
          <AddToList kind="recipe" id={craft.recipeId} label="Add materials to list" />
          {craft.crafters.length && !craft.bop ? (
            <Link href={`/requests?recipe=${craft.recipeId}`} className="rounded border border-neutral-600 px-2 py-0.5 hover:border-amber-500/60 hover:text-amber-200">
              Ask for it
            </Link>
          ) : null}
        </div>
      ) : null}
      {buy && action.buy ? (
        <p className="flex items-center gap-1 text-gray-400">
          Auction house: <Money c={action.buy} />
        </p>
      ) : null}
    </div>
  );
}
