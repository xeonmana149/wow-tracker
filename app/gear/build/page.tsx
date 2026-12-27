import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadClassData } from "../../../lib/server-data";
import { supabase } from "../../../lib/supabase";
import BuildEditor from "./BuildEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Talent build · WoW Forever Tracker" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

// Makes or changes one of a character's talent builds (?build=), and puts a
// new one on a gear set (?set=)
export default async function BuildPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const who = one(q.who);
  if (!who || !/^[0-9a-f-]{36}$/i.test(who)) notFound();
  const { data: c } = await supabase.from("characters").select("id, name, class").eq("id", who).maybeSingle();
  if (!c) notFound();
  const data = await loadClassData(c.class);
  return (
    <main className="mx-auto max-w-[1500px] p-4 md:p-6">
      {data ? <BuildEditor key={`${who}${one(q.build)}`} character={{ id: c.id, name: c.name }} data={data} buildId={one(q.build)} setId={one(q.set)} /> : <p className="rounded bg-neutral-800 p-4">The {c.class} talents couldn&apos;t be loaded. Try again in a minute.</p>}
    </main>
  );
}
