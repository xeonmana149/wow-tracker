"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LIVE, MAX_NOTE, MAX_TIMES, type Action, type Side, type Status } from "../../lib/craftRequestRules";
import type { Material, RecipeInfo, RequestView } from "../../lib/craftRequests";
import { ItemIcon, Money } from "../auction/ui";
import LocalTime from "../LocalTime";
import { callRequests, type Mine } from "./api";

const STATUS: Record<Status, { text: string; cls: string }> = {
  open: { text: "Asked", cls: "border-amber-500/50 text-amber-300" },
  accepted: { text: "Accepted", cls: "border-sky-500/50 text-sky-300" },
  ready: { text: "Materials ready", cls: "border-emerald-500/50 text-emerald-300" },
  delivered: { text: "Delivered", cls: "border-emerald-500/50 text-emerald-300" },
  declined: { text: "Declined", cls: "border-neutral-600 text-gray-400" },
  cancelled: { text: "Cancelled", cls: "border-neutral-600 text-gray-400" },
};
const ACTION: Record<Action, string> = { accept: "I'll craft it", decline: "Can't do it", ready: "Materials are ready", deliver: "I've got it", cancel: "Cancel request" };
const MAIN: Action[] = ["accept", "ready", "deliver"];

const box = "rounded-lg border border-neutral-700 bg-neutral-900/80 p-4";
const field = "rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm";

export default function Requests({ recipe }: { recipe: RecipeInfo | null }) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [problem, setProblem] = useState<{ signedOut: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function call(method: "GET" | "POST" | "PATCH" | "DELETE", body?: unknown): Promise<boolean> {
    setBusy(true);
    const a = await callRequests(method, body);
    setBusy(false);
    if (a.ok) setMine(a.data);
    setProblem(a.ok ? null : a);
    return a.ok;
  }
  useEffect(() => {
    let alive = true;
    callRequests().then((a) => {
      if (!alive) return;
      if (a.ok) setMine(a.data);
      else setProblem(a);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (problem?.signedOut)
    return (
      <p className={`mt-4 ${box} text-gray-300`}>
        <Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to ask for a craft or see your requests.
      </p>
    );

  return (
    <>
      {problem && <p role="alert" className="mt-4 rounded border border-red-500/50 bg-red-950/40 p-3 text-red-200">{problem.error}</p>}
      {recipe && (sent
        ? <p role="status" className={`mt-4 ${box} text-emerald-300`}>Request sent. It&apos;s in your list below.</p>
        : <Draft r={{ ...recipe, who: recipe.who.filter((w) => w.user !== mine?.me) }} characters={mine?.characters ?? []} ready={!!mine && !busy} send={async (b) => setSent(await call("POST", b))} />)}
      {!mine ? (!problem && <p className="mt-4 text-gray-400">Loading your requests...</p>) : <RequestList requests={mine.requests} busy={busy} move={(id, action) => call("PATCH", { id, action })} remove={(id) => call("DELETE", { id })} />}
    </>
  );
}

export function RequestList({ requests, busy, move, remove }: { requests: RequestView[]; busy: boolean; move: (id: string, action: Action) => void; remove: (id: string) => void }) {
  const live = requests.filter((r) => LIVE.includes(r.status));
  const done = requests.filter((r) => !LIVE.includes(r.status));
  const groups = [
    { title: "Waiting on you", list: live.filter((r) => r.waiting) },
    { title: "Waiting on someone else", list: live.filter((r) => !r.waiting) },
  ];
  if (!requests.length) return <p className={`mt-4 ${box} text-gray-400`}>No requests yet. Search for something above to ask for one.</p>;
  return (
    <>
      {groups.map((g) => g.list.length > 0 && (
        <section key={g.title} className="mt-6">
          <h2 className="text-xl font-bold">{g.title}</h2>
          <div className="mt-2 grid items-start gap-4 lg:grid-cols-2">
            {g.list.map((r) => <Card key={r.id} r={r} busy={busy} move={move} remove={remove} />)}
          </div>
        </section>
      ))}
      {done.length > 0 && (
        <details className={`mt-6 ${box}`}>
          <summary className="cursor-pointer font-bold">Finished ({done.length})</summary>
          <div className="mt-3 grid items-start gap-4 lg:grid-cols-2">
            {done.map((r) => <Card key={r.id} r={r} busy={busy} move={move} remove={remove} />)}
          </div>
        </details>
      )}
    </>
  );
}

function RecipeName({ r }: { r: RequestView["recipe"] }) {
  const name = <span className="font-bold" style={{ color: r.color }}>{r.name}</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <ItemIcon src={r.icon} size={32} />
      {r.item ? <Link href={`/auction/item/${r.item}`} className="hover:underline">{name}</Link> : name}
    </span>
  );
}

const Mats = ({ list }: { list: Material[] }) => (
  <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
    {list.map((x) => (
      <li key={x.id} className="inline-flex items-center gap-1.5">
        <ItemIcon src={x.icon} size={18} />
        <span className="tabular-nums text-gray-400">{x.need}x</span>
        <span style={{ color: x.color }}>{x.name}</span>
      </li>
    ))}
  </ul>
);

function Card({ r, busy, move, remove }: { r: RequestView; busy: boolean; move: (id: string, action: Action) => void; remove: (id: string) => void }) {
  const [sure, setSure] = useState(false);
  const them = r.side === "requester" ? r.crafter : r.requester;
  const who = (p: { name: string; character: string | null }) => (p.character ? `${p.name} (${p.character})` : p.name);
  const by = (side: Side) => r.materials.filter((x) => x.by === side);
  const title = (side: Side) => (side === r.side ? "You bring" : `${side === "requester" ? r.requester.name : r.crafter?.name ?? "The crafter"} brings`);
  return (
    <article className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RecipeName r={r.recipe} />
        <span className={`rounded border px-2 py-0.5 text-xs ${STATUS[r.status].cls}`}>{STATUS[r.status].text}</span>
      </div>
      <p className="mt-2 text-sm text-gray-300">
        {r.side === "requester" ? (them ? `You asked ${who(them)}` : "You asked anyone who can") : `${who(r.requester)} asked ${r.crafter ? "you" : "anyone who can"}`}
        {" "}to craft it {r.times === 1 ? "once" : `${r.times} times`}{r.recipe.makes ? `, ${r.recipe.makes} each time` : ""}.
      </p>
      {(["requester", "crafter"] as const).map((side) => by(side).length > 0 && (
        <div key={side} className="mt-3 text-sm">
          <h3 className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
            {title(side)} {r.cost[side] ? <>· about <Money c={r.cost[side]!} /></> : r.cost[side] === null ? "· not all of it is listed right now" : null}
          </h3>
          <Mats list={by(side)} />
        </div>
      ))}
      {r.tip > 0 && <p className="mt-3 flex items-center gap-2 text-sm">Tip: <Money c={r.tip} /></p>}
      {r.note && <p className="mt-3 whitespace-pre-wrap break-words border-l-2 border-neutral-600 pl-3 text-sm text-gray-300">{r.note}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {[...r.actions].sort((a, b) => Number(MAIN.includes(b)) - Number(MAIN.includes(a))).map((a) => (
          <button key={a} type="button" disabled={busy} onClick={() => move(r.id, a)} className={`tab-btn disabled:opacity-50 ${MAIN.includes(a) ? "tab-btn-active" : ""}`}>
            {ACTION[a]}
          </button>
        ))}
        {r.removable && (sure ? (
          <>
            <span className="text-sm">{r.crafter ? "Remove it for both of you?" : "Remove it for good?"}</span>
            <button type="button" disabled={busy} onClick={() => remove(r.id)} className="tab-btn tab-btn-active disabled:opacity-50">Yes, remove</button>
            <button type="button" onClick={() => setSure(false)} className="tab-btn">Keep it</button>
          </>
        ) : <button type="button" disabled={busy} onClick={() => setSure(true)} className="tab-btn disabled:opacity-50">Remove</button>)}
        <span className="ml-auto text-xs text-gray-500">
          <LocalTime iso={r.updated} opts={{ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }} />
        </span>
      </div>
    </article>
  );
}

export function Draft({ r, characters, ready, send }: { r: RecipeInfo; characters: string[]; ready: boolean; send: (body: unknown) => void }) {
  const [crafter, setCrafter] = useState("");
  const [times, setTimes] = useState("1");
  const [mine, setMine] = useState<number[]>(r.materials.map((x) => x.id));
  const [gold, setGold] = useState("");
  const [note, setNote] = useState("");
  const [character, setCharacter] = useState("");
  const n = Number(times);
  const good = Number.isInteger(n) && n >= 1 && n <= MAX_TIMES;
  const tip = Math.round(Number(gold || 0) * 10000);
  const stop = r.bop
    ? `This binds when it's made, so nobody can craft it for you. It needs your own ${r.prof}.`
    : !r.who.length
      ? "Nobody else here has synced this recipe yet."
      : null;
  return (
    <section className="mt-4 rounded-lg border border-amber-700/60 bg-neutral-900/85 p-4">
      <h2 className="text-lg font-bold">Ask for a craft</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <RecipeName r={r} />
        <span className="text-sm text-gray-400">{r.prof}{r.makes ? `, makes ${r.makes} each time` : ""}</span>
      </div>
      {stop ? <p className="mt-3 text-sm text-amber-300">{stop}</p> : (
        <form
          className="mt-4 flex flex-col gap-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (good && ready) send({ recipe: r.id, crafter: crafter || null, times: n, brings: mine, tip, note, character: character || characters[0] });
          }}
        >
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col gap-1">
              Who should craft it?
              <select value={crafter} onChange={(e) => setCrafter(e.target.value)} className={field}>
                <option value="">Anyone who can</option>
                {r.who.map((w) => <option key={w.user} value={w.user}>{w.owner} ({w.characters.join(", ")})</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Number of crafts
              <input type="number" min={1} max={MAX_TIMES} required value={times} onChange={(e) => setTimes(e.target.value)} className={`${field} w-28`} />
            </label>
            <label className="flex flex-col gap-1">
              Tip in gold (optional)
              <input type="number" min={0} max={10000} step="0.01" value={gold} onChange={(e) => setGold(e.target.value)} className={`${field} w-32`} />
            </label>
            {characters.length > 1 && (
              <label className="flex flex-col gap-1">
                Send it to
                <select value={character || characters[0]} onChange={(e) => setCharacter(e.target.value)} className={field}>
                  {characters.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            )}
          </div>
          <fieldset>
            <legend>Tick the materials you&apos;ll bring. The crafter supplies the rest.</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {r.materials.map((x) => (
                <label key={x.id} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={mine.includes(x.id)} onChange={(e) => setMine((l) => (e.target.checked ? [...l, x.id] : l.filter((id) => id !== x.id)))} />
                  <ItemIcon src={x.icon} size={18} />
                  <span className="tabular-nums text-gray-400">{x.need * (good ? n : 1)}x</span>
                  <span style={{ color: x.color }}>{x.name}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-gray-400">
              {r.cost === null ? "Not every material is listed on the Auction House right now." : <>All the materials for one craft cost about <Money c={r.cost} /> today.</>}
            </p>
          </fieldset>
          <label className="flex flex-col gap-1">
            Note (optional)
            <textarea rows={2} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} className={`${field} max-w-2xl`} />
          </label>
          <button type="submit" disabled={!ready || !good} className="tab-btn tab-btn-active self-start disabled:opacity-50">Send request</button>
        </form>
      )}
    </section>
  );
}
