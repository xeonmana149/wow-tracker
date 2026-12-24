import Link from "next/link";
import { redirect } from "next/navigation";
import { collectionLog, haveOf, placeItems, placeLog, progress, type ItemLog, type LogItem } from "../../../lib/collectionLog";
import { classIcon, iconUrlForFileId, wowIconUrl } from "../../../lib/icons";
import { itemIconUrls } from "../../../lib/spellIcons";
import { ItemTooltips } from "../../ActivityText";
import GameIcon from "../../GameIcon";
import LocalTime from "../../LocalTime";
import WhoPicker from "../WhoPicker";
import { MarkKey } from "../../SourceMark";

export const dynamic = "force-dynamic";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
const COLORS = ["#9d9d9d", "#ffffff", "#1eff00", "#0070dd", "#a335ee", "#ff8000"];
// The encyclopedia has some icons by name and some by number
const iconOf = (i: LogItem) => (!i.icon ? null : /^\d+$/.test(i.icon) ? iconUrlForFileId(Number(i.icon)) : wowIconUrl(i.icon.toLowerCase()));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export async function generateMetadata({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const log = await collectionLog().catch(() => null);
  return { title: `${log?.places.find((p) => p.key === place)?.name ?? "Place"} · Collection Log` };
}

export default async function PlacePage({ params, searchParams }: { params: Promise<{ place: string }>; searchParams: Promise<{ who?: string; show?: string }> }) {
  const [{ place: key }, { who: asked, show }, log] = await Promise.all([params, searchParams, collectionLog()]);
  const place = log.places.find((p) => p.key === key);
  if (!place) redirect("/collections");
  const who = log.people.find((p) => p.id === asked) ?? null;
  const missing = show === "missing";
  const link = (id: string | null, miss = missing) => {
    const s = new URLSearchParams({ ...(id ? { who: id } : {}), ...(miss ? { show: "missing" } : {}) }).toString();
    return `/collections/${key}${s ? `?${s}` : ""}`;
  };

  const items = placeItems(place);
  const people = log.people.filter((p) => p.id === who?.id || items.some((i) => haveOf(log, p.name).has(i.id)));
  const n = progress(log, place, who);
  const got = (r: ItemLog) => (who ? r.owners.some((o) => o.person.id === who.id) : r.owners.length > 0);
  const bosses = placeLog(log, place, who)
    .map((b) => ({ ...b, total: b.items.length, have: b.items.filter(got).length, items: missing ? b.items.filter((r) => !got(r)) : b.items }))
    .filter((b) => b.items.length);
  // A count of kills only fits an item one boss drops
  const once = new Set<number>();
  const shared = new Set<number>();
  for (const i of place.bosses.flatMap((b) => b.loot)) (once.has(i.id) ? shared : once).add(i.id);
  const icons = await itemIconUrls(items.filter((i) => !iconOf(i)).map((i) => i.id), 300).catch(() => new Map<number, string>());

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <Link href={who ? `/collections?who=${who.id}` : "/collections"} className="text-sm text-amber-300 hover:underline">
        ← Collection Log
      </Link>
      <h1 className="mt-2 text-3xl font-bold">{place.name}</h1>
      <p className="mt-3 text-gray-400">
        <b className="text-amber-300">{n.have}</b> of {n.total} drops ({Math.round((100 * n.have) / n.total)}%) {who ? `collected by ${who.name}` : "collected by someone here"} · {n.seen} seen by the group
      </p>
      <WhoPicker people={people} who={who} href={(id) => link(id)} />
      <Link href={link(who?.id ?? null, !missing)} className={`tab-btn mt-2 inline-block ${missing ? "tab-btn-active" : ""}`}>
        {missing ? "Show all drops" : "Only what's missing"}
      </Link>

      {bosses.length === 0 && <p className="mt-6 text-gray-400">Nothing missing here. The whole place is done.</p>}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        {bosses.map((b) => (
          <details key={b.name} className="group/boss rounded-lg border border-neutral-700 bg-neutral-900/80">
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 p-4 [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="text-amber-300 transition-transform group-open/boss:rotate-90">›</span>
              <h2 className="text-lg font-bold">{b.name}</h2>
              <span className="text-sm">
                <b className="text-amber-300">{b.have}</b> of {b.total}
              </span>
              <span className="ml-auto text-xs text-gray-400">
                {b.name === "Other drops" ? "Wowhead doesn't say which boss" : b.kills ? `${plural(b.kills, "kill")} logged${who ? " with them" : ""}, loot recorded on ${b.watched}` : who ? "No kills logged with them" : "No kills logged"}
              </span>
            </summary>
            <ul className="divide-y divide-neutral-800 px-4 pb-3">
              {b.items.map((r) => (
                <li key={r.item.id} className="flex items-start gap-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={iconOf(r.item) ?? icons.get(r.item.id) ?? wowIconUrl("inv_misc_questionmark")}
                    alt=""
                    width={34}
                    height={34}
                    loading="lazy"
                    className={`rounded border border-neutral-700 ${got(r) ? "" : "opacity-40 grayscale"}`}
                  />
                  <div className="min-w-0 flex-1">
                    <a
                      href={`https://www.wowhead.com/forever/item=${r.item.id}`}
                      data-wowhead={`item=${r.item.id}&domain=forever`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold hover:underline"
                      style={{ color: COLORS[r.item.quality] ?? COLORS[1] }}
                    >
                      {r.item.name}
                    </a>
                    {r.item.slot && <span className="ml-2 text-xs text-gray-500">{r.item.slot}</span>}
                    <p className="text-xs text-gray-400">
                      {r.last ? (
                        <>
                          Dropped {r.seen === 1 ? "once" : r.seen === 2 ? "twice" : `${r.seen} times`}, last on{" "}
                          <Link href={`/runs?run=${r.last.run}`} className="text-amber-300 hover:underline">
                            <LocalTime iso={new Date(r.last.at * 1000).toISOString()} opts={DAY} />
                          </Link>
                          {b.name !== "Other drops" && !shared.has(r.item.id) && b.watched > r.seen && `, out of ${b.watched} recorded kills`}
                          {r.dry > 0 && ` · ${plural(r.dry, "kill")} since`}
                        </>
                      ) : r.owners.length ? (
                        "Collected, but no recorded drop"
                      ) : r.dry > 0 ? (
                        `Not seen in ${plural(r.dry, "recorded kill")}`
                      ) : (
                        "Not seen yet"
                      )}
                    </p>
                    {r.owners.length > 0 && (
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {r.owners.map((o) => (
                          <li key={o.person.id} className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 text-xs">
                            <GameIcon name={classIcon(o.person.cls)} label={o.person.cls} size={14} />
                            {o.person.name}
                            <span className="text-gray-400">{o.equipped ? "wearing it" : o.won ? "won it" : "got it"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <p className="mt-6 max-w-3xl text-xs text-gray-500">
        {log.since && (
          <>
            Loot has been recorded since <LocalTime iso={new Date(log.since * 1000).toISOString()} opts={DAY} />. Older drops only count if someone is wearing them.{" "}
          </>
        )}
        Kills only count when someone&apos;s addon recorded the loot. How long it&apos;s been doesn&apos;t change the chance next time.
      </p>
      <MarkKey show={["recorded"]} className="mt-2" />
      <ItemTooltips />
    </main>
  );
}
