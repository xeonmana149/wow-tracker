import Link from "next/link";
import { notFound } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { armoryUrl, getArmoryCollections, sinceText, type ArmoryMount, type ArmoryPet } from "../../../../lib/armory";

// Mount and pet journals from Blizzard's Forever armory (2026-12-03, "add
// collections, including pet journal and mounts"). Collected first, the
// rest faded. ?tab=pets switches journals; ?missing=hide leaves out what
// isn't collected yet.
export const dynamic = "force-dynamic";

const QUALITY_COLORS: Record<string, string> = {
  POOR: "#9d9d9d",
  COMMON: "#ffffff",
  UNCOMMON: "#1eff00",
  RARE: "#0070dd",
  EPIC: "#a335ee",
  LEGENDARY: "#ff8000",
};

type Entry = { key: string; name: string; image: string | null; collected: boolean; quality: string | null; sub: string | null };

function mountEntry(m: ArmoryMount): Entry {
  return {
    key: `m${m.id}`,
    name: m.name,
    image: m.render?.url ?? null,
    collected: !!m.collected,
    quality: (m.quality as { enum?: string } | undefined)?.enum ?? null,
    sub: null,
  };
}

function petEntry(p: ArmoryPet): Entry {
  return {
    key: `p${p.id}-${p.name}`,
    name: p.name,
    image: p.render?.url ?? p.icon?.url ?? null,
    collected: !!p.collected,
    quality: (p.quality as { enum?: string } | undefined)?.enum ?? null,
    sub: [p.family?.name, p.collected && p.level ? `Level ${p.level}` : null].filter(Boolean).join(" · ") || null,
  };
}

export default async function CollectionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; missing?: string }>;
}) {
  const { id } = await params;
  const { tab, missing } = await searchParams;
  const { data: character } = await supabase.from("characters").select("id, name, ruleset").eq("id", id).single();
  if (!character) notFound();

  const armory = await getArmoryCollections(character.name, character.ruleset);
  const showPets = tab === "pets";
  const hideMissing = missing === "hide";

  const mounts = (armory?.mounts ?? []).map(mountEntry);
  const pets = (armory?.pets ?? []).map(petEntry);
  const all = showPets ? pets : mounts;
  const collected = all.filter((e) => e.collected).length;
  const shown = [...all]
    .filter((e) => !hideMissing || e.collected)
    .sort((a, b) => Number(b.collected) - Number(a.collected) || a.name.localeCompare(b.name));
  const pct = all.length ? (collected / all.length) * 100 : 0;

  const href = (t: "mounts" | "pets", hide: boolean) => {
    const q = new URLSearchParams();
    if (t === "pets") q.set("tab", "pets");
    if (hide) q.set("missing", "hide");
    const s = q.toString();
    return `/character/${id}/collections${s ? `?${s}` : ""}`;
  };
  const tabClass = (on: boolean) =>
    `rounded px-3 py-1 ${on ? "bg-blue-600 text-white" : "bg-neutral-800 text-gray-300 hover:bg-neutral-700"}`;
  const updated = sinceText(armory?.character.lastUpdatedTimestamp?.iso8601);

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <Link href={`/character/${id}`} className="text-sm text-gray-400">
        ← {character.name}
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Collections</h1>
      <p className="mt-1 text-sm text-gray-400">
        Mounts and pets from the{" "}
        <a href={armoryUrl(character.name, "collections/mounts")} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
          Forever armory
        </a>
        {updated ? `, updated ${updated}` : ""}. Blizzard refreshes it after you log out, so it can lag behind the game.
      </p>

      {!armory ? (
        <section className="mt-4 rounded bg-neutral-800 p-4 text-sm text-gray-400">
          The Forever armory doesn&apos;t have this character yet, or couldn&apos;t be reached. Try again later.
        </section>
      ) : (
        <>
          <nav className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <Link href={href("mounts", hideMissing)} className={tabClass(!showPets)}>
              Mounts <span className="text-xs opacity-80">{mounts.filter((e) => e.collected).length}/{mounts.length}</span>
            </Link>
            <Link href={href("pets", hideMissing)} className={tabClass(showPets)}>
              Pets <span className="text-xs opacity-80">{pets.filter((e) => e.collected).length}/{pets.length}</span>
            </Link>
            <span className="flex-1" />
            <Link href={href(showPets ? "pets" : "mounts", !hideMissing)} className={tabClass(false)}>
              {hideMissing ? "Show missing" : "Hide missing"}
            </Link>
          </nav>

          <section className="mt-4 rounded bg-neutral-800 p-4">
            <div className="flex items-baseline justify-between text-sm">
              <h2 className="font-bold">{showPets ? "Pet journal" : "Mount journal"}</h2>
              <span className="tabular-nums text-gray-400">
                {collected} of {all.length} collected ({Math.round(pct)}%)
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded bg-neutral-900">
              <div className="h-full bg-yellow-600" style={{ width: `${pct}%` }} />
            </div>

            {shown.length === 0 ? (
              <p className="mt-4 text-sm text-gray-500">None collected yet.</p>
            ) : (
              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                {shown.map((e) => (
                  <li
                    key={e.key}
                    className={`collection-card overflow-hidden rounded border border-neutral-700 bg-neutral-900/40 ${e.collected ? "" : "missing"}`}
                  >
                    <div className="aspect-square bg-neutral-950">
                      {e.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={e.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : null}
                    </div>
                    <div className="px-2 py-1.5">
                      <p
                        className="truncate text-sm font-semibold"
                        style={{ color: e.collected && e.quality ? QUALITY_COLORS[e.quality] : undefined }}
                        title={e.name}
                      >
                        {e.name}
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {e.collected ? e.sub ?? "Collected" : "Not collected"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
