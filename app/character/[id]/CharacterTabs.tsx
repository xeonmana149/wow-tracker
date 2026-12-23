"use client";

import { useSyncExternalStore, type ReactNode } from "react";

export type CharacterTab = { key: string; label: string; content: ReactNode };

const watch = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

// The character page a part at a time (2026-12-23: it was 10,000 pixels tall
// on a phone, with Pre-BiS near the bottom). The open tab is in the address,
// so it can be linked to and Back works. Every tab stays mounted, so
// half-finished edits survive a look at another one.
export default function CharacterTabs({ tabs }: { tabs: CharacterTab[] }) {
  const hash = useSyncExternalStore(watch, () => window.location.hash.slice(1), () => "");
  const open = tabs.some((t) => t.key === hash) ? hash : tabs[0].key;
  return (
    <>
      <nav aria-label="Character sections" className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <a
            key={t.key}
            href={`#${t.key}`}
            onClick={(e) => {
              // Changes the address without the browser jumping about
              e.preventDefault();
              window.history.pushState(window.history.state, "", `#${t.key}`);
              window.dispatchEvent(new Event("hashchange"));
            }}
            aria-current={open === t.key ? "true" : undefined}
            className={`tab-btn shrink-0 ${open === t.key ? "tab-btn-active" : ""}`}
          >
            {t.label}
          </a>
        ))}
      </nav>
      {tabs.map((t) => (
        <div key={t.key} hidden={open !== t.key}>
          {t.content}
        </div>
      ))}
    </>
  );
}
