"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import { addToPreBis, addToWishlist } from "../lib/itemLists";
import { supabase } from "../lib/supabase";
import { readWho } from "../lib/whoCookie";
import type { MenuItem } from "./api/items/menu/route";
import { addToList, parseState, readRaw } from "./auction/shoppingStore";
import { Money } from "./auction/ui";

// Right-click (or hold, on Android) any item on the site for what can be
// done with it. One listener covers every page: an item is any link to its
// Wowhead, encyclopedia or auction page, or anything with data-item-id.
// Shift + right-click still opens the browser's own menu.

type Open = { id: number; x: number; y: number; href: string | null; text: string; from: HTMLElement | null };
type Mine = { id: string; name: string }[];

const asked = new Map<number, Promise<MenuItem | null>>();
function look(id: number) {
  let p = asked.get(id);
  if (!p) {
    p = fetch(`/api/items/menu?id=${id}`).then((r) => (r.ok ? (r.json() as Promise<MenuItem>) : null)).catch(() => null);
    asked.set(id, p);
    p.then((x) => { if (!x) asked.delete(id); });
  }
  return p;
}

function itemAt(target: EventTarget | null): Omit<Open, "x" | "y"> | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("a[href], [data-item-id]");
  if (!el) return null;
  const href = el instanceof HTMLAnchorElement ? el.href : null;
  const url = href ? new URL(href) : null;
  const id = Number(
    el.dataset.itemId ??
      (url?.hostname.endsWith("wowhead.com") ? /\/item=(\d+)/.exec(url.pathname) : url?.origin === location.origin ? /^\/(?:auction|encyclopedia)\/item\/(\d+)$/.exec(url.pathname) : null)?.[1]
  );
  return id > 0 ? { id, href, text: el.dataset.itemId ? "" : (el.textContent ?? "").trim().slice(0, 60), from: el } : null;
}

export default function ItemMenu() {
  const [open, setOpen] = useState<Open | null>(null);
  const path = usePathname();
  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if (e.shiftKey || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest(".item-menu")) return;
      const hit = itemAt(e.target);
      if (!hit) return setOpen(null);
      e.preventDefault();
      // The keyboard's menu key gives no position
      const box = hit.from!.getBoundingClientRect();
      const mouse = e.clientX || e.clientY;
      setOpen({ ...hit, x: mouse ? e.clientX : box.left, y: mouse ? e.clientY : box.bottom });
    };
    document.addEventListener("contextmenu", onMenu);
    return () => document.removeEventListener("contextmenu", onMenu);
  }, []);
  return open ? <Menu key={`${open.id}|${open.x}|${open.y}|${path}`} o={open} path={path} close={() => setOpen(null)} /> : null;
}

function Menu({ o, path, close }: { o: Open; path: string; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [item, setItem] = useState<MenuItem | null | undefined>(undefined);
  const [mine, setMine] = useState<Mine | null>(null);
  const [who, setWho] = useState("");
  const [said, setSaid] = useState<Record<string, string>>({});
  const startPath = useRef(path);

  useEffect(() => {
    let alive = true;
    look(o.id).then((x) => alive && setItem(x));
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user.id;
      const rows = user ? (await supabase.from("characters").select("id, name").eq("user_id", user).order("level", { ascending: false }).order("name")).data ?? [] : [];
      if (!alive) return;
      const chosen = readWho();
      setMine(rows);
      setWho((rows.find((r) => r.id === chosen) ?? rows[0])?.id ?? "");
    });
    return () => { alive = false; };
  }, [o.id]);

  // Kept on screen, whatever it grows to
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      el.style.left = `${Math.max(8, Math.min(o.x, innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${Math.max(8, Math.min(o.y, innerHeight - el.offsetHeight - 8))}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [o.x, o.y]);

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("scroll", away, true);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("scroll", away, true);
      window.removeEventListener("blur", close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close only clears the menu
  }, []);

  useEffect(() => { if (path !== startPath.current) close(); }); // a link in it was followed

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      close();
      o.from?.focus({ preventScroll: true });
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (e.target instanceof HTMLSelectElement) return;
      e.preventDefault();
      const all = [...box.current!.querySelectorAll<HTMLElement>("a, button:not(:disabled), select")];
      const i = all.indexOf(document.activeElement as HTMLElement);
      all[e.key === "ArrowDown" ? (i + 1) % all.length : i <= 0 ? all.length - 1 : i - 1]?.focus();
    }
  }

  const say = (key: string, text: string) => setSaid((s) => ({ ...s, [key]: text }));
  async function put(key: string, add: () => Promise<{ ok: true } | { ok: false; message: string }>, name: string) {
    say(key, "Adding…");
    const r = await add().catch(() => ({ ok: false as const, message: "That didn't work. Try again." }));
    say(key, r.ok ? `Added for ${name}` : r.message);
  }
  function shop() {
    addToList("item", o.id, 1);
    const s = parseState(readRaw());
    const l = s.lists.find((x) => x.id === s.active);
    const n = l?.items.find((e) => e.kind === "item" && e.id === o.id)?.n;
    say("shop", n ? `On ${s.lists.length > 1 ? l!.name : "your shopping list"} (${n})` : "That list is full");
  }

  const me = mine?.find((c) => c.id === who);
  const wowhead = `https://www.wowhead.com/forever/item=${o.id}`;
  return (
    <div ref={box} className="item-menu" role="dialog" aria-label={`${item?.name ?? (o.text || "Item")} menu`} tabIndex={-1} onKeyDown={onKey}>
      <p className="item-menu-name" style={{ color: item?.color ?? undefined }}>{item?.name ?? (o.text || "Item")}</p>
      {item === undefined && <p className="item-menu-note">Loading…</p>}
      {item === null && <p className="item-menu-note">Couldn&apos;t look this item up.</p>}
      {item?.market && (
        <>
          <Link href={`/auction/item/${o.id}`}>Auction price <span>{item.price ? <Money c={item.price} /> : "none listed"}</span></Link>
          <Link href={`/auction/item/${o.id}#alert`}>Set a price alert</Link>
          <button type="button" onClick={shop}>{said.shop ?? "Add to shopping list"}</button>
        </>
      )}
      {item?.guide && <Link href={`/encyclopedia/item/${o.id}`}>Where it comes from</Link>}
      {item?.known && me && (
        <div className="item-menu-part">
          {mine!.length > 1 ? (
            <label>
              For{" "}
              <select value={who} onChange={(e) => { setWho(e.target.value); setSaid({}); }}>
                {mine!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          ) : null}
          {item.slot && <button type="button" disabled={!!said.bis} onClick={() => put("bis", () => addToPreBis(supabase, { characterId: me.id, itemId: o.id, slot: item.slot }), me.name)}>{said.bis ?? "Add to Pre-BiS"}</button>}
          <button type="button" disabled={!!said.wish} onClick={() => put("wish", () => addToWishlist(supabase, { characterId: me.id, itemId: o.id, itemName: item.name }), me.name)}>{said.wish ?? "Add to wishlist"}</button>
          {item.slot && <Link href={`/character/${me.id}/compare?b=try&try=${o.id}&slot=${encodeURIComponent(item.slot)}`}>Compare with what they&apos;re wearing</Link>}
        </div>
      )}
      <div className="item-menu-part">
        <a href={wowhead} target="_blank" rel="noreferrer" onClick={close}>Open on Wowhead</a>
        {o.href && !o.href.startsWith(wowhead) && <a href={o.href} target="_blank" rel="noreferrer" onClick={close}>Open link in new tab</a>}
        <button type="button" onClick={() => navigator.clipboard.writeText(o.href ?? wowhead).then(() => say("copy", "Copied"), () => say("copy", "Couldn't copy"))}>{said.copy ?? "Copy link"}</button>
      </div>
    </div>
  );
}
