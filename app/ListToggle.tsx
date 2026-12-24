"use client";

import { useRouter } from "next/navigation";
import { useSyncExternalStore, useTransition } from "react";
import { LIST_NAME, type ListKind } from "../lib/bisSlots";
import { asKind, LIST_COOKIE } from "../lib/listCookie";

// The Pre-BiS / BiS switch. One choice for the whole site: every page that
// tracks a gear list follows it.
const CHANGED = "wft-list-changed";
const read = () => asKind(new RegExp(`(?:^|; )${LIST_COOKIE}=(\\w+)`).exec(document.cookie)?.[1]);
const listen = (f: () => void) => {
  window.addEventListener(CHANGED, f);
  return () => window.removeEventListener(CHANGED, f);
};
// `server`: what the server drew the page with, when it knew
export const useListKind = (server: ListKind = "prebis") => useSyncExternalStore(listen, read, () => server);
export function setListKind(kind: ListKind) {
  document.cookie = `${LIST_COOKIE}=${kind}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(CHANGED));
}

// `refresh`: the page's own numbers come from the server, so ask for them again
export default function ListToggle({ server, refresh = false, className = "" }: { server?: ListKind; refresh?: boolean; className?: string }) {
  const kind = useListKind(server);
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <div role="group" aria-label="Gear list to track" aria-busy={busy} className={`inline-flex shrink-0 rounded bg-neutral-950/70 p-0.5 text-sm ${busy ? "opacity-60" : ""} ${className}`}>
      {(["prebis", "bis"] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={kind === k}
          onClick={() => {
            setListKind(k);
            if (refresh) start(() => router.refresh());
          }}
          className={`rounded px-3 py-1 font-semibold ${kind === k ? "bg-amber-500/25 text-amber-200" : "text-gray-300 hover:text-white"}`}
        >
          {LIST_NAME[k]}
        </button>
      ))}
    </div>
  );
}
