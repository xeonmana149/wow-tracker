"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, PHONE_LINKS } from "./navLinks";

// Left sidebar (2026-09-28 layout rework, matching the reference screenshot
// Jordan sent) - the site's real navigation now lives here, vertically,
// instead of as a row of buttons across the top nav bar. SiteNav.tsx keeps
// the brand/search/login area in a slim top bar; this owns "which page am
// I on", same as the mockup's persistent left rail.
//
// Below md, this goes off-canvas (position: fixed, slid out to the left) and
// a bar along the bottom of the screen takes over: the pages used most, and
// More, which slides this out (2026-12-24, from the site review).
export default function SiteSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <>
      <nav className="phone-bar" aria-label="Main pages">
        {PHONE_LINKS.map((l) => (
          <Link key={l.href} href={l.href} onClick={() => setOpen(false)} aria-current={isActive(l.href) ? "page" : undefined}>
            {l.icon}
            <span>{l.label}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>More</span>
        </button>
      </nav>

      {open && <div className="sidebar-overlay md:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <Link href="/" className="sidebar-brand" onClick={() => setOpen(false)}>
          WoW Forever Tracker
        </Link>

        <nav className="sidebar-nav">
          {NAV_GROUPS.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="sidebar-nav mb-3">
              <span className="px-1 text-xs font-semibold text-gray-400" aria-hidden="true">
                {g.label}
              </span>
              {g.links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={`sidebar-link ${isActive(l.href) ? "sidebar-link-active" : ""}`}
                >
                  {l.icon}
                  <span>{l.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
