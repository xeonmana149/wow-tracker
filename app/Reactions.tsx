"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bragTitle } from "../lib/bragKinds";
import { EMOJI, EMOJI_NAME, type Emoji } from "../lib/reactions";
import { loadSocial, react, useSocial } from "./social";

// Under an activity post: what friends thought of it. Your own posts get a
// link to a picture of it instead of a button to react.
export default function Reactions({ post, kind, owner }: { post: string; kind: string; owner: string }) {
  const social = useSocial();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => void loadSocial(), []);
  if (!social?.canReact) return null;
  const all = social.posts[post] ?? [];
  const mine = all.find((r) => r.by === social.me)?.e ?? null;
  const own = owner === social.me;
  const set = async (e: Emoji) => {
    setBusy(true);
    setError((await react(post, mine === e ? null : e)) ?? "");
    setBusy(false);
    setOpen(false);
  };
  const chips = EMOJI.map((e) => ({ e, by: all.filter((r) => r.e === e).map((r) => r.name) })).filter((c) => c.by.length);
  const chip = "rounded-full border px-1.5 py-px text-xs leading-5";
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1 text-gray-300">
      {chips.map(({ e, by }) => {
        const label = `${EMOJI_NAME[e]}: ${by.join(", ")}`;
        const look = `${chip} ${mine === e ? "border-amber-500/70 bg-amber-500/15" : "border-neutral-600 bg-neutral-900/60"}`;
        return own ? <span key={e} title={label} role="img" aria-label={label} className={look}>{e} {by.length}</span> : <button key={e} type="button" title={label} aria-label={label} aria-pressed={mine === e} disabled={busy} onClick={() => set(e)} className={look}>{e} {by.length}</button>;
      })}
      {!own && (open ? (
        EMOJI.map((e) => <button key={`p${e}`} type="button" aria-label={EMOJI_NAME[e]} title={EMOJI_NAME[e]} disabled={busy} onClick={() => set(e)} className="rounded px-1 text-base leading-6 hover:bg-white/10 disabled:opacity-50">{e}</button>)
      ) : <button type="button" onClick={() => setOpen(true)} className="rounded px-1 text-xs text-gray-400 hover:text-amber-200">React</button>)}
      {own && bragTitle(kind) && <Link href={`/brag?post=${post}`} className="px-1 text-xs text-gray-400 hover:text-amber-200">Card</Link>}
      {error && <span role="status" className="text-xs text-red-300">{error}</span>}
    </span>
  );
}
