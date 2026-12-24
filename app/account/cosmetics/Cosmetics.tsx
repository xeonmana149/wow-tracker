"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { characterAvatarUrl, classIcon, iconUrl } from "../../../lib/icons";
import { canLead, LOOKS, optionsFor, PARTS, partsFor, type Look, type LookPart, type MyLooks, type Wearer } from "../../../lib/looks";
import { supabase } from "../../../lib/supabase";
import { frameClass, lookSaved, nameClass, TitledPlayer } from "../../Look";

const GROUPS = [...new Set(LOOKS.frame.flatMap((o) => o.group ?? []))].sort();

const HEAD: Record<LookPart, { title: string; none: string }> = {
  title: { title: "Title", none: "No title" },
  frame: { title: "Frame", none: "No frame" },
  color: { title: "Name colour", none: "Plain" },
};

// Unlocks older than this are checked again once the page is up
const OLD_MS = 10 * 60_000;

async function call(save?: { id: string; look: Look }, fresh = false): Promise<MyLooks | string> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) return "login";
  try {
    const res = await fetch(`/api/looks/mine${fresh ? "?fresh" : ""}`, {
      method: save ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(save ? { "Content-Type": "application/json" } : {}) },
      ...(save ? { body: JSON.stringify({ ...save.look, for: save.id }) } : {}),
    });
    const json = await res.json();
    return res.ok ? json : (json.error ?? "That didn't work.");
  } catch {
    return "Couldn't reach the site. Try again in a minute.";
  }
}

export default function Cosmetics() {
  const [mine, setMine] = useState<MyLooks | string | null>(null);
  const [who, setWho] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Look>>({}); // changes not saved yet, by whose
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [checking, setChecking] = useState(false);
  const [find, setFind] = useState("");
  const [group, setGroup] = useState("");
  const [had, setHad] = useState(false);
  useEffect(() => {
    let alive = true;
    call().then((m) => {
      if (!alive) return;
      setMine(m);
      if (typeof m === "string") return;
      const want = new URLSearchParams(window.location.search).get("for");
      setWho((m.wearers.find((w) => w.id === want) ?? m.wearers[0]).id);
      if (Date.now() - m.at < OLD_MS) return;
      setChecking(true);
      call(undefined, true).then((n) => {
        if (!alive) return;
        setChecking(false);
        // Keeps the looks, which may have been saved in the meantime
        if (typeof n !== "string") setMine((was) => (was && typeof was !== "string" ? { ...n, wearers: n.wearers.map((w) => ({ ...w, look: was.wearers.find((x) => x.id === w.id)?.look ?? w.look })) } : n));
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  if (mine === "login") return <p className="mt-6"><Link href="/login" className="text-amber-300 hover:underline">Log in</Link> to pick yours.</p>;
  if (typeof mine === "string") return <p className="mt-6 text-red-400">{mine}</p>;
  const me = mine?.wearers.find((w) => w.id === who) ?? mine?.wearers[0];
  if (!mine || !me) return <p className="mt-6 text-gray-400" role="status">Checking what you&apos;ve unlocked. This can take a few seconds.</p>;

  const draft = drafts[me.id] ?? me.look;
  const setDraft = (l: Look) => setDrafts({ ...drafts, [me.id]: l });
  const account = me.kind === "account";
  const locked = PARTS.filter((p) => draft[p] && !me.open[p].includes(draft[p]!));
  const differs = (w: Wearer) => {
    const d = drafts[w.id];
    return !!d && (PARTS.some((p) => d[p] !== w.look[p]) || !!d.front !== !!w.look.front);
  };
  const changed = differs(me);
  const choose = (id: string) => {
    setWho(id);
    setSaid("");
    window.history.replaceState(null, "", id === mine.me ? "/account/cosmetics" : `/account/cosmetics?for=${id}`);
  };
  const pick = (p: LookPart, key: string | null) => {
    const next = { ...draft, [p]: key };
    if (!canLead(next.title)) delete next.front;
    setDraft(next);
    setSaid("");
  };
  const save = async () => {
    setBusy(true);
    const m = await call({ id: me.id, look: draft });
    setBusy(false);
    if (typeof m === "string") return setSaid(m === "login" ? "Log in again to save." : m);
    const look = m.wearers.find((w) => w.id === me.id)?.look ?? draft;
    setMine((was) => (was && typeof was !== "string" ? { ...was, wearers: was.wearers.map((w) => (w.id === me.id ? { ...w, look } : w)) } : was));
    setDraft(look);
    lookSaved(me.kind, me.id, look);
    setSaid("Saved. Friends will see it within a few minutes.");
  };
  const face = (size: number, frame: string | null, pic = me.pic) => (
    <span className={`relative inline-block shrink-0 rounded-full ${frameClass(frame)}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pic && <img src={characterAvatarUrl(pic.id)!} alt="" onError={(e) => { const i = iconUrl(classIcon(pic.cls) ?? ""); if (i && !e.currentTarget.src.endsWith(i)) e.currentTarget.src = i; }} className="h-full w-full rounded-full border border-amber-900/70 bg-black object-cover" />}
    </span>
  );

  return (
    <>
      <div role="group" aria-label="Whose look" className="mt-4 flex flex-wrap gap-2">
        {mine.wearers.map((w) => (
          <button key={w.id} type="button" aria-pressed={w.id === me.id} onClick={() => choose(w.id)} className={`flex items-center gap-2 rounded border px-2.5 py-1.5 text-left text-sm ${w.id === me.id ? "border-amber-400 bg-amber-500/10" : "border-neutral-700 bg-neutral-800 hover:border-neutral-500"}`}>
            {w.kind === "character" && face(32, (drafts[w.id] ?? w.look).frame, w.pic)}
            <span>
              <span className="block font-semibold">{w.name}{differs(w) && <span className="text-amber-300" title="Not saved yet"> •<span className="sr-only"> not saved yet</span></span>}</span>
              <span className="block text-xs text-gray-400">{w.kind === "account" ? "Account" : `${w.open.title.length + w.open.frame.length} unlocked`}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="sticky top-2 z-20 mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-amber-700 bg-neutral-900 p-4 shadow-lg shadow-black/50" aria-label="How you'll look">
        {face(64, draft.frame)}
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-xl font-bold"><TitledPlayer name={me.name} look={draft} /></p>
          {canLead(draft.title) && (
            <label className="mt-1 flex items-center gap-2 text-sm text-gray-300">
              <input type="checkbox" checked={!!draft.front} onChange={(e) => { setDraft({ ...draft, front: e.target.checked ? true : undefined }); setSaid(""); }} className="h-4 w-4 accent-amber-500" />
              Title before the name
            </label>
          )}
        </div>
        <div className="flex items-center gap-2">
          {changed && <button type="button" onClick={() => { setDraft(me.look); setSaid(""); }} className="rounded bg-neutral-700 px-3 py-1.5 text-sm font-semibold">Undo</button>}
          <button type="button" onClick={save} disabled={!changed || busy || locked.length > 0} className="rounded bg-amber-600 px-4 py-1.5 text-sm font-bold text-black disabled:opacity-40">{busy ? "Saving" : "Save"}</button>
        </div>
        <p role="status" className="w-full text-sm text-gray-300 empty:hidden">{locked.length ? `Just a preview: ${account ? "you haven't" : `${me.name} hasn't`} unlocked ${locked.length > 1 ? "all of these" : "this"} yet.` : said || (checking ? "Checking for anything new you've unlocked." : "")}</p>
      </section>

      {partsFor(me.kind).map((p) => {
        const all = [...optionsFor(me.kind, p)].sort((a, b) => Number(me.open[p].includes(b.key)) - Number(me.open[p].includes(a.key)));
        const words = find.toLowerCase().split(/\s+/).filter(Boolean);
        const list = p !== "frame" ? all : all.filter((o) => {
          const text = `${o.name} ${o.group} ${me.how.frame[o.key] ?? ""}`.toLowerCase();
          return (!group || o.group === group) && (!had || me.open.frame.includes(o.key)) && words.every((w) => text.includes(w));
        });
        const box = (on: boolean) => `flex min-h-16 items-center gap-3 rounded border p-3 text-left ${on ? "border-amber-400 bg-amber-500/10" : "border-neutral-700 bg-neutral-800 hover:border-neutral-500"}`;
        return (
          <section key={p} className="mt-6">
            <h2 className="text-lg font-bold">{HEAD[p].title} <span className="text-sm font-normal text-gray-400">{me.open[p].filter((k) => all.some((o) => o.key === k)).length} of {all.length} unlocked</span></h2>
            {p === "frame" && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-gray-300">
                <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search frames" aria-label="Search frames" className="min-w-0 flex-1 basis-40 rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-gray-100 sm:max-w-xs" />
                <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Frame category" className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100">
                  <option value="">All categories</option>
                  {GROUPS.map((g) => <option key={g}>{g}</option>)}
                </select>
                <label className="flex items-center gap-2"><input type="checkbox" checked={had} onChange={(e) => setHad(e.target.checked)} className="h-4 w-4 accent-amber-500" />Unlocked only</label>
              </div>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <button type="button" aria-pressed={!draft[p]} onClick={() => pick(p, null)} className={box(!draft[p])}>
                {p === "frame" && face(56, null)}
                <span className="font-semibold">{HEAD[p].none}</span>
              </button>
              {list.map((o) => {
                const open = me.open[p].includes(o.key);
                return (
                  <button key={o.key} type="button" aria-pressed={draft[p] === o.key} onClick={() => pick(p, o.key)} className={box(draft[p] === o.key)}>
                    {p === "frame" && <span className={open ? "" : "opacity-50"}>{face(56, o.key)}</span>}
                    <span className="min-w-0">
                      <span className={`font-semibold ${open ? "" : "opacity-70"} ${p === "color" ? nameClass(o.key) : ""}`}>{o.name}</span>
                      <span className="block text-xs text-gray-400">{open ? <span className="text-green-400">✓ <span className="sr-only">Unlocked: </span></span> : "Locked: "}{me.how[p][o.key]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {list.length === 0 && <p role="status" className="mt-3 text-sm text-gray-400">No frames match.</p>}
          </section>
        );
      })}
    </>
  );
}
