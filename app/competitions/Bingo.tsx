import Link from "next/link";
import type { Card } from "../../lib/groupBingo";

// The week's shared card. Four across on every screen, so lines read as lines.
export default function Bingo({ card, over }: { card: Card; over: boolean }) {
  const inLine = new Set(card.lines.flat());
  const lines = card.lines.length;
  return (
    <section id="bingo" className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/80 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Group bingo</h2>
        <span className="text-sm font-bold text-amber-300">{card.done === 16 ? "Full card!" : `${card.done} of 16${lines ? `, ${lines} ${lines === 1 ? "line" : "lines"}` : ""}`}</span>
      </div>
      <p className="mt-1 text-xs text-gray-400">One card for all of you, new every Monday. {over ? "This one is finished." : "Squares fill in by themselves as your runs sync. A drop counts every time you see it, whoever wins it. Four in a row makes a line."}</p>
      <ol className="mt-3 grid grid-cols-4 gap-1.5 sm:gap-2">
        {card.squares.map((s, i) => {
          const done = s.n >= s.need;
          const look = inLine.has(i) ? "border-amber-400 bg-amber-500/20" : done ? "border-emerald-600 bg-emerald-900/30" : "border-neutral-700 bg-neutral-800";
          const body = (
            <>
              <span className={`text-[11px] leading-tight sm:text-sm ${done ? "font-bold text-gray-100" : "text-gray-300"}`}>{s.text}</span>
              <span className={`mt-auto pt-1 text-[10px] leading-tight sm:text-xs ${done ? "text-emerald-300" : "text-gray-400"}`}>{done ? <>✓ <span className="max-sm:sr-only">{s.who.join(", ")}</span></> : s.need > 1 ? `${s.n} / ${s.need}` : ""}</span>
            </>
          );
          const box = `flex min-h-[84px] min-w-0 flex-col rounded border p-1.5 [overflow-wrap:anywhere] sm:p-2.5 ${look}`;
          return <li key={s.key} className="flex min-w-0">{done && s.href ? <Link href={s.href} className={`${box} w-full hover:border-amber-300`}>{body}</Link> : <div className={`${box} w-full`}>{body}</div>}</li>;
        })}
      </ol>
    </section>
  );
}
