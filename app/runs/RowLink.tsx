"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

// A table row that opens `href` when clicked anywhere (2026-12-08, "make it
// so this whole thing is clickable ... except if you click on the name of
// the player"). Clicks on a link or button inside the row go to that
// instead; ctrl/cmd or middle click opens the run in a new tab.
export default function RowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  const inner = (t: EventTarget | null) => t instanceof Element && t.closest("a, button, input, select, summary");
  return (
    <tr
      className={`cursor-pointer ${className ?? ""}`}
      onClick={(e) => {
        if (inner(e.target) || window.getSelection()?.toString()) return;
        if (e.ctrlKey || e.metaKey) window.open(href, "_blank");
        else router.push(href);
      }}
      onAuxClick={(e) => {
        if (e.button === 1 && !inner(e.target)) window.open(href, "_blank");
      }}
    >
      {children}
    </tr>
  );
}
