import type { Mvp } from "../../lib/mvp";
import type { Player } from "../../lib/competitionTypes";
import { characterAvatarUrl, classIcon } from "../../lib/icons";
import GameIcon from "../GameIcon";
import { PlayerName } from "../Look";

const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

// Who carried the week, and everyone's points beside each other
export default function MvpCard({ mvp, players, over }: { mvp: Mvp; players: Player[]; over: boolean }) {
  const of = (id: string) => players.find((p) => p.id === id)!;
  const shown = mvp.table.slice(0, 5);
  if (!shown.length) return null;
  const first = mvp.who.length === 1 ? of(mvp.who[0]) : null;
  const best = first ? mvp.table[0].best : [];
  return (
    <section id="mvp" className="mt-4 rounded-lg border border-amber-700 bg-neutral-900/80 p-4">
      <p className="text-xs text-gray-400">{over ? "MVP of the week" : "MVP so far this week"}</p>
      {mvp.who.length ? (
        <div className="mt-1 flex items-center gap-3">
          {first?.main && <GameIcon src={characterAvatarUrl(first.main.id)} name={classIcon(first.main.cls)} label={first.main.cls} size={48} round />}
          <div>
            <h2 className="text-2xl font-bold text-amber-300">{first ? <PlayerName id={first.id} name={first.name} badge={false} /> : list(mvp.who.map((id) => of(id).name))}</h2>
            <p className="text-sm text-gray-300">
              {mvp.points} points{mvp.who.length > 1 ? " each" : ""}
              {best.length > 0 && `. Best at ${list(best.map((b) => b.toLowerCase().replace("pvp", "PvP")))}`}
            </p>
          </div>
        </div>
      ) : (
        <h2 className="mt-1 text-xl font-bold">{over ? "Nobody did enough to earn it" : "Nobody has done enough yet"}</h2>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className={`w-full text-sm ${shown.length < 4 ? "max-sm:table-fixed" : ""}`}>
          <thead>
            <tr className="align-bottom">
              <th className="py-1.5 pr-2 text-left text-xs font-normal text-gray-400">Points</th>
              {shown.map((x) => <th key={x.player} className="px-1 py-1.5 text-right font-semibold [overflow-wrap:anywhere] max-sm:text-xs sm:px-2"><PlayerName id={x.player} name={of(x.player).name} badge={false} /></th>)}
            </tr>
          </thead>
          <tbody>
            {mvp.parts.map((p) => {
              const top = Math.max(0, ...Object.values(p.scores).map((s) => s.points));
              return (
                <tr key={p.key} className="border-t border-neutral-800 align-top">
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal text-gray-300">{p.name} <span className="whitespace-nowrap text-xs text-gray-500">of {p.weight}</span></th>
                  {shown.map((x) => {
                    const s = p.scores[x.player];
                    return (
                      <td key={x.player} className="px-1 py-1.5 text-right tabular-nums sm:px-2">
                        {s ? <><span className={s.points === top ? "font-bold text-amber-300" : ""}>{s.points < 1 ? "<1" : Math.round(s.points)}</span><span className="block text-xs text-gray-400 max-sm:text-[10px] max-sm:leading-tight">{s.text}</span></> : <span className="text-gray-600">0</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr className="border-t border-neutral-600 font-bold">
              <th scope="row" className="py-1.5 pr-2 text-left">Total</th>
              {shown.map((x) => <td key={x.player} className="px-1 py-1.5 text-right tabular-nums sm:px-2 text-amber-300">{x.points}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <details className="mt-3 text-xs text-gray-400">
        <summary className="cursor-pointer hover:text-gray-200">How the points work</summary>
        <p className="mt-2">Whoever did the most of something gets all its points, and everyone else gets their share. It takes a fair amount to be worth the full points. All of a player&apos;s characters count together.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">{mvp.parts.map((p) => <li key={p.key}><b>{p.name}, {p.weight}:</b> {p.rule}</li>)}</ul>
      </details>
    </section>
  );
}
