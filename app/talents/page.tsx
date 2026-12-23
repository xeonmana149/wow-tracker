import type { Metadata } from "next";
import Link from "next/link";
import { SPECS } from "../../lib/options";
import { loadClassData } from "../../lib/server-data";
import { buildSummary, decodeBuild } from "../../lib/buildLink";
import SharedBuild from "./SharedBuild";

type Search = Promise<{ class?: string | string[]; b?: string | string[] }>;

async function read(searchParams: Search) {
  const q = await searchParams;
  const cls = Object.keys(SPECS).find((c) => typeof q.class === "string" && c.toLowerCase() === q.class.toLowerCase()) ?? null;
  const code = typeof q.b === "string" ? q.b : "";
  const data = cls ? await loadClassData(cls) : null;
  return { cls, code, data, build: data ? decodeBuild(data, code) : null };
}

// What a link looks like when it's pasted into Discord
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { cls, data, build } = await read(searchParams);
  if (!cls || !data || !build || Object.keys(build.ranks).length === 0) return { title: cls ? `${cls} talents` : "Talent builds" };
  const { split, main } = buildSummary(data, build.ranks);
  const title = `${main} ${cls} build · ${split}`;
  const description = data.trees.map((t) => t.name).join(" / ") + ". Open it to see every talent, or change it for yourself.";
  return { title, description, openGraph: { title, description } };
}

export default async function TalentsPage({ searchParams }: { searchParams: Search }) {
  const { cls, code, data, build } = await read(searchParams);

  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Talent builds</h1>
      <p className="mb-4 mt-1 text-gray-400">Pick a class, spend the points and send the link to a friend.</p>

      <nav aria-label="Class" className={`mb-5 flex gap-2 ${cls ? "overflow-x-auto pb-1 md:flex-wrap" : "flex-wrap"}`}>
        {Object.keys(SPECS).map((c) => (
          <Link
            key={c}
            href={`/talents?class=${c.toLowerCase()}`}
            aria-current={c === cls ? "page" : undefined}
            className={`tab-btn shrink-0 ${c === cls ? "tab-btn-active" : ""}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/talent-icons/class_${c.toLowerCase()}.jpg`} alt="" className="h-5 w-5 rounded" />
            {c}
          </Link>
        ))}
      </nav>

      {data && build ? (
        <SharedBuild key={`${cls}-${code}`} data={data} shared={build} />
      ) : cls ? (
        <p className="rounded bg-neutral-800 p-4">The {cls} trees couldn&apos;t be loaded. Try again in a minute.</p>
      ) : null}

      <p className="mt-8 text-xs text-gray-500">
        Talent data from{" "}
        <Link href="https://talentsforever.com" className="text-blue-400">
          Talents Forever
        </Link>
        , used under{" "}
        <Link href="https://creativecommons.org/licenses/by/4.0/" className="text-blue-400">
          CC BY 4.0
        </Link>
        . Talent names, icons and tooltip text belong to Blizzard Entertainment.
      </p>
    </main>
  );
}
