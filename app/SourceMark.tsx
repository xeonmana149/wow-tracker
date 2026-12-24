import Link from "next/link";

// Where a number comes from (2026-12-24). One set of five labels for the
// whole site; /labels explains them. Always a word beside the colour.
export type Mark = "forever" | "recorded" | "estimate" | "classic" | "old";

export const MARKS: Record<Mark, { word: string; about: string }> = {
  forever: { word: "Forever", about: "WoW Forever's own data, from Blizzard or Wowhead's Forever pages" },
  recorded: { word: "Recorded", about: "seen in game by someone here" },
  estimate: { word: "Estimate", about: "worked out from what the site can see, so it can be off" },
  classic: { word: "Classic", about: "from Classic, and may be different in Forever" },
  old: { word: "Old", about: "hasn't been checked for a while, so it may have changed" },
};

export default function SourceMark({ k, about }: { k: Mark; about?: string }) {
  return (
    <span className={`src-mark src-${k}`} title={about ?? `${MARKS[k].word}: ${MARKS[k].about}`}>
      {MARKS[k].word}
    </span>
  );
}

// A drop chance and whose it is
export function Chance({ text, forever }: { text: string; forever?: boolean }) {
  return (
    <span className="whitespace-nowrap">
      {text} <SourceMark k={forever ? "forever" : "classic"} about={forever ? "Drop chance on Forever, from Wowhead" : "Drop chance in Classic; may differ on Forever"} />
    </span>
  );
}

// The line under a list that uses labels
export function MarkKey({ show, className = "" }: { show: Mark[]; className?: string }) {
  return (
    <p className={`text-xs text-gray-400 ${className}`}>
      {show.map((k) => (
        <span key={k} className="mr-3">
          <SourceMark k={k} /> {MARKS[k].about}.
        </span>
      ))}
      <Link href="/labels" className="whitespace-nowrap text-amber-300 hover:underline">What the labels mean</Link>
    </p>
  );
}

// How far to trust an average of n things
export const trust = (n: number, fair: number, good: number) => (n >= good ? "High" : n >= fair ? "Medium" : "Low");
