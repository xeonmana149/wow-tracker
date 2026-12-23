"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createList, deleteList, MAX_COUNT, MAX_LISTS, MAX_NAME, renameList, setCount, setHave, type ShopList } from "../../../lib/shoppingLists";
import { loadGoldLight } from "../../goals/api";
import { changeLists, newId, onListChange, parseState, pickList, readRaw, refreshLists, type ListEntry, type ShopState } from "../shoppingStore";
import { Empty, ItemIcon, Money, Panel, TD, TH, TR } from "../ui";
import AccountSaving from "./AccountSaving";

type Ref = { id: number; name: string; color: string; icon: string | null };
type PricedEntry = ListEntry & { name: string; prof?: string; made?: Ref | null; makes?: number; worth?: number; missing?: boolean };
type BuyLine = Ref & { qty: number; have: number; cost: number; got: number; from: "vendor" | "ah" | "mixed" | null; dearest: number };
type Priced = { snapT: number; entries: PricedEntry[]; buy: BuyLine[]; total: number; used: number; short: boolean; worth: number };

const FROM: Record<string, string> = { vendor: "vendor", ah: "auction house", mixed: "auction + vendor" };
const IDEAS = ["Raid consumables", "Profession levelling", "A friend's craft"];
const field = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-gray-100";
const quiet = "text-xs text-gray-400 hover:text-amber-200";

// A number box that can be emptied while typing
function Count({ value, min, max, onSet, label }: { value: number; min: number; max: number; onSet: (n: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={text ?? value}
      onChange={(e) => {
        setText(e.target.value);
        const n = Math.floor(Number(e.target.value));
        if (e.target.value !== "" && n >= min) onSet(Math.min(max, n));
      }}
      onBlur={() => setText(null)}
      className={`w-20 ${field}`}
      aria-label={label}
    />
  );
}

export default function ShoppingList() {
  // null on the server and in the first client render, so hydration matches.
  const raw = useSyncExternalStore(onListChange, readRaw, () => null);
  const state = useMemo(() => (raw === null ? null : parseState(raw)), [raw]);

  useEffect(() => {
    refreshLists();
    const back = () => document.visibilityState === "visible" && refreshLists();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  if (!state) return <p className="text-sm text-gray-400">Loading your lists...</p>;
  const list = state.lists.find((l) => l.id === state.active) ?? null;
  return (
    <div className="space-y-4">
      <Lists state={state} />
      {list ? <OneList key={list.id} list={list} /> : <NothingYet />}
      <AccountSaving state={state} />
    </div>
  );
}

function Lists({ state }: { state: ShopState }) {
  const [name, setName] = useState<string | null>(null);
  const make = (n: string) => {
    if (!n.trim()) return;
    const id = newId();
    changeLists(createList(id, n), id);
    setName(null);
  };
  const ideas = IDEAS.filter((i) => !state.lists.some((l) => l.name === i));
  return (
    <div>
      <nav aria-label="Your shopping lists" className="flex flex-wrap gap-2">
        {state.lists.map((l) => (
          <button key={l.id} type="button" onClick={() => pickList(l.id)} aria-pressed={l.id === state.active} className={`tab-btn ${l.id === state.active ? "tab-btn-active" : ""}`}>
            {l.name} ({l.items.length})
          </button>
        ))}
        {state.lists.length < MAX_LISTS && name === null && (
          <button type="button" onClick={() => setName("")} className="tab-btn">+ New list</button>
        )}
      </nav>
      {name !== null && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            make(name);
          }}
        >
          <input autoFocus value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} placeholder="What's it for?" aria-label="Name of the new list" className={field} />
          <button type="submit" disabled={!name.trim()} className="tab-btn disabled:opacity-50">Create</button>
          <button type="button" onClick={() => setName(null)} className={quiet}>Cancel</button>
          {ideas.map((i) => (
            <button key={i} type="button" onClick={() => make(i)} className="rounded border border-neutral-600 px-2 py-0.5 text-xs text-gray-300 hover:border-amber-500/60 hover:text-amber-200">{i}</button>
          ))}
        </form>
      )}
    </div>
  );
}

function NothingYet() {
  const house = useSearchParams().get("house");
  return (
    <Empty>
      Nothing here yet. Add crafts from{" "}
      <Link className="text-amber-300 hover:underline" href={`/auction/crafting${house ? `?house=${house}` : ""}`}>Crafting profits</Link>{" "}
      or any item page, and this works out exactly what to buy and what it costs from the cheapest listings up. New items go to the list that&apos;s open here.
    </Empty>
  );
}

function Header({ list, priced }: { list: ShopList; priced: Priced | null }) {
  const [name, setName] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState("");
  // Names and amounts only: what you own and what it costs stay with you
  const text = priced ? [list.name, ...priced.entries.map((e) => `${e.n}x ${e.name}`), "", "Materials:", ...priced.buy.map((b) => `${b.qty}x ${b.name}`)].join("\n") : "";
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      {name === null ? (
        <h2 className="font-semibold text-gray-100">{list.name}</h2>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            changeLists(renameList(list.id, name));
            setName(null);
          }}
        >
          <input autoFocus value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} aria-label="New name" className={field} />
          <button type="submit" disabled={!name.trim()} className={quiet}>Save</button>
        </form>
      )}
      <span className="ml-auto flex flex-wrap items-center gap-4">
        {name === null && <button type="button" onClick={() => setName(list.name)} className={quiet}>Rename</button>}
        {priced && (
          <button
            type="button"
            className={quiet}
            title="Names and amounts only, no prices"
            onClick={() => navigator.clipboard.writeText(text).then(() => setCopied("Copied"), () => setCopied("Couldn't copy"))}
          >
            {copied || "Copy as text"}
          </button>
        )}
        {sure ? (
          <>
            <button type="button" onClick={() => changeLists(deleteList(list.id))} className="text-xs text-red-300 hover:underline">Yes, delete this list</button>
            <button type="button" onClick={() => setSure(false)} className={quiet}>Keep it</button>
          </>
        ) : (
          <button type="button" onClick={() => (list.items.length ? setSure(true) : changeLists(deleteList(list.id)))} className="text-xs text-gray-400 hover:text-red-300">Delete list</button>
        )}
      </span>
    </div>
  );
}

function OneList({ list }: { list: ShopList }) {
  const house = useSearchParams().get("house");
  const [priced, setPriced] = useState<Priced | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const q = house ? `?house=${house}` : "";
  const ask = JSON.stringify({ house: house ? Number(house) : undefined, list: list.items, have: list.have });
  const empty = !list.items.length;

  useEffect(() => {
    if (empty) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/market/shopping", { method: "POST", headers: { "Content-Type": "application/json" }, body: ask });
        const json = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
        setPriced(json);
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Couldn't price the list");
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [ask, empty]);

  useEffect(() => {
    let alive = true;
    loadGoldLight().then((a) => alive && a.ok && setFree(a.data.wallet.free));
    return () => {
      alive = false;
    };
  }, []);

  if (empty)
    return (
      <>
        <Panel><Header list={list} priced={null} /></Panel>
        <NothingYet />
      </>
    );

  const byKey = new Map(priced?.entries.map((e) => [`${e.kind}:${e.id}`, e]) ?? []);
  const profit = priced ? priced.worth - priced.used : 0;
  const crafts = list.items.some((e) => e.kind === "recipe");
  const missing = priced?.buy.some((b) => b.got < b.qty - b.have) ?? false;
  return (
    <>
      <Panel>
        <Header list={list} priced={priced} />
        <ul className="divide-y divide-neutral-800">
          {list.items.map((e) => {
            const p = byKey.get(`${e.kind}:${e.id}`);
            const name = p?.name ?? "item";
            return (
              <li key={`${e.kind}:${e.id}`} className="flex flex-wrap items-center gap-3 py-2">
                <Count value={e.n} min={1} max={MAX_COUNT} onSet={(n) => changeLists(setCount(list.id, e.kind, e.id, n))} label={`How many ${name}`} />
                <span className="text-xs text-gray-500">{e.kind === "recipe" ? "crafts of" : "x"}</span>
                {p?.made ? (
                  <Link href={`/auction/item/${p.made.id}${q}`} className="inline-flex items-center gap-2 hover:underline">
                    <ItemIcon src={p.made.icon} size={22} />
                    <span className="font-semibold" style={{ color: p.made.color }}>{e.kind === "recipe" ? p.name : p.made.name}</span>
                  </Link>
                ) : (
                  <span className="text-gray-300">{p?.name ?? `#${e.id}`}</span>
                )}
                {p?.prof && <span className="text-xs text-gray-500">{p.prof}</span>}
                {e.kind === "recipe" && p?.makes !== undefined && p.makes !== e.n && <span className="text-xs text-gray-500">makes {p.makes}</span>}
                <span className="ml-auto flex items-center gap-3 text-sm">
                  {p?.worth ? <span className="text-gray-400">sells for about <Money c={p.worth} /></span> : null}
                  <button type="button" onClick={() => changeLists(setCount(list.id, e.kind, e.id, 0))} className="text-xs text-gray-500 hover:text-red-300" aria-label={`Remove ${name}`}>Remove</button>
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {priced && (
        <Panel>
          <h2 className="font-semibold text-gray-100">What to buy</h2>
          <div className="mb-3 mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-gray-300">
            <span>Gold needed now {missing && "at least "}<b><Money c={priced.total} /></b></span>
            {free !== null && (
              <span className={free >= priced.total ? "text-emerald-300" : "text-amber-300"}>
                {free >= priced.total ? <>you have <Money c={free} /> free to spend</> : <><Money c={priced.total - free} /> more than your free gold</>}
              </span>
            )}
            {priced.used !== priced.total && <span>everything on it is worth <Money c={priced.used} /></span>}
            {crafts && priced.worth > 0 && !priced.short && (
              <span>
                crafts sell for about <Money c={priced.worth} /> after the cut, <span className={profit >= 0 ? "text-emerald-300" : "text-red-300"}><Money c={profit} sign /></span> on the materials
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className={TH}>Item</th>
                  <th className={`${TH} text-right`}>Need</th>
                  <th className={TH}>Already have</th>
                  <th className={`${TH} text-right`}>Costs</th>
                  <th className={`${TH} text-right`}>Pay up to</th>
                  <th className={TH}>From</th>
                </tr>
              </thead>
              <tbody>
                {priced.buy.map((b) => {
                  const buy = b.qty - b.have;
                  return (
                    <tr key={b.id} className={TR}>
                      <td className={TD}>
                        <Link href={`/auction/item/${b.id}${q}`} className="inline-flex items-center gap-2 hover:underline">
                          <ItemIcon src={b.icon} size={22} />
                          <span className="font-semibold" style={{ color: b.color }}>{b.name}</span>
                        </Link>
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>{b.qty.toLocaleString("en-US")}</td>
                      <td className={TD}><Count value={list.have[b.id] ?? 0} min={0} max={100000} onSet={(n) => changeLists(setHave(list.id, b.id, n))} label={`${b.name} you already have`} /></td>
                      <td className={`${TD} text-right`}>{buy ? <Money c={b.cost} /> : "-"}</td>
                      <td className={`${TD} text-right`}>{b.dearest ? <Money c={b.dearest} /> : "-"}</td>
                      <td className={TD}>
                        {!buy ? (
                          <span className="text-xs text-emerald-300">you have enough</span>
                        ) : b.got < buy ? (
                          <span className="text-xs text-amber-300">{b.got ? `only ${b.got.toLocaleString("en-US")} listed, ` : "none listed, "}{(buy - b.got).toLocaleString("en-US")} not priced</span>
                        ) : (
                          <span className="text-xs text-gray-400">{b.from ? FROM[b.from] : "-"}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            &quot;Pay up to&quot; is the dearest single listing you&apos;d need to buy. Prices are from the latest hourly snapshot. The site can&apos;t see your bags or bank, so type in what you already have.
          </p>
        </Panel>
      )}
    </>
  );
}
