"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

// With `href`, a tab that has a page of its own
export type CharacterTab = { key: string; label: string; content?: ReactNode; href?: string };

const watch = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

// The character page a part at a time (2026-12-23: it was 10,000 pixels tall
// on a phone, with Pre-BiS near the bottom). The open tab is in the address,
// so it can be linked to and Back works. Every tab stays mounted, so
// half-finished edits survive a look at another one. The row of tabs stays at
// the top of the screen while the tab under it is read.
export default function CharacterTabs({ tabs }: { tabs: CharacterTab[] }) {
  const hash = useSyncExternalStore(watch, () => window.location.hash.slice(1), () => "");
  const router = useRouter();
  const moved = tabs.find((t) => t.href && t.key === hash)?.href;
  const open = tabs.some((t) => t.key === hash && !t.href) ? hash : tabs[0].key;
  // Old links to a tab that has moved
  useEffect(() => {
    if (!moved) return;
    const set = new URLSearchParams(window.location.search).get("set");
    router.replace(moved + (set ? `&set=${encodeURIComponent(set)}` : ""));
  }, [moved, router]);
  const top = useRef<HTMLDivElement | null>(null);
  const nav = useRef<HTMLElement | null>(null);

  // On a phone the row scrolls sideways: keep the open tab in sight
  useEffect(() => {
    const row = nav.current;
    const on = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && on) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.clientWidth) / 2 });
  }, [open]);

  return (
    <>
      <div ref={top} />
      <nav ref={nav} aria-label="Character sections" className="char-tabs">
        {tabs.map((t) => t.href ? <Link key={t.key} href={t.href} className="tab-btn shrink-0">{t.label}</Link> : (
          <a
            key={t.key}
            href={`#${t.key}`}
            onClick={(e) => {
              // Changes the address without the browser jumping about
              e.preventDefault();
              window.history.pushState(window.history.state, "", `#${t.key}`);
              window.dispatchEvent(new Event("hashchange"));
              // From partway down one tab, the next opens at its start
              if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
            }}
            aria-current={open === t.key ? "true" : undefined}
            className={`tab-btn shrink-0 ${open === t.key ? "tab-btn-active" : ""}`}
          >
            {t.label}
          </a>
        ))}
      </nav>
      {tabs.filter((t) => !t.href).map((t) => (
        <div key={t.key} hidden={open !== t.key} className="char-panel">
          {t.content}
        </div>
      ))}
    </>
  );
}
