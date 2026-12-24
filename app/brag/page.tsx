import type { Metadata } from "next";
import Link from "next/link";
import { bragFor, bragPath, type BragQuery } from "../../lib/brag";
import ShareCard from "./ShareCard";

// One brag card, to save, copy or paste in Discord as a link
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const asked = (q: Record<string, string | string[] | undefined>): BragQuery => {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  return { post: one("post"), user: one("user"), kind: one("kind"), what: one("what") };
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = asked(await searchParams);
  const b = await bragFor(q).catch(() => null);
  if (!b) return { title: "Brag card · WoW Forever Tracker" };
  const title = `${b.who}: ${b.big}${b.small ? ` ${b.small.charAt(0).toLowerCase()}${b.small.slice(1)}` : ""}`;
  const images = [{ url: `/api/brag?${bragPath(q)}`, width: 1200, height: 630, alt: title }];
  return { title: `${title} · WoW Forever Tracker`, openGraph: { title, siteName: "WoW Forever Tracker", images }, twitter: { card: "summary_large_image", title, images } };
}

export default async function BragPage({ searchParams }: Props) {
  const q = asked(await searchParams);
  const b = await bragFor(q).catch((e) => (console.error("brag:", e), "failed" as const));
  return (
    <main className="mx-auto max-w-[900px] p-4 md:p-6">
      <h1 className="text-3xl font-bold">Brag card</h1>
      {b === "failed" ? <p className="mt-4 text-red-300">That couldn&apos;t load. Try again in a minute.</p> : b ? (
        <ShareCard src={`/api/brag?${bragPath(q)}`} alt={`${b.title}. ${b.who}: ${b.big}${b.small ? `, ${b.small}` : ""}`} name={`${b.who} ${b.title}`.replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase()} />
      ) : (
        <p className="mt-4 text-gray-300">Pick something to show off: press <b>Card</b> on one of your own posts in the Activity panel, or on one of your best results in <Link href="/competitions#rivalries" className="text-amber-300 hover:underline">Rivalries</Link>.</p>
      )}
    </main>
  );
}
