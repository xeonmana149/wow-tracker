"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, PHONE_LINKS } from "./navLinks";

// The site's menu (redesigned 2026-12-24): the four pages used most, then
// sections that fold, then News and Account held at the bottom. Tall screens
// show every page; screens under 768px high open one section at a time.
//
// Below md it goes off-canvas and a bar along the bottom of the screen takes
// over: the pages used most, and More, which slides this out.

const SHORT = "(max-width: 767px), (max-height: 767px)";
function onShortChange(notify: () => void) {
  const media = window.matchMedia(SHORT);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

// Sections folded on a tall screen, remembered in this browser
const FOLDED = "wft-menu-folded";
const listeners = new Set<() => void>();
let unsaved = ""; // used when storage is blocked
function readFolded() {
  try { return localStorage.getItem(FOLDED) ?? ""; } catch { return unsaved; }
}
function toggleFolded(label: string) {
  const now = readFolded().split("|").filter(Boolean);
  unsaved = (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]).join("|");
  try { localStorage.setItem(FOLDED, unsaved); } catch { /* private window */ }
  listeners.forEach((l) => l());
}
function onFoldedChange(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

const matches = (path: string, href: string) => path === href || (href !== "/" && path.startsWith(`${href}/`));

function SidebarLinks({ path, compact, close }: { path: string; compact: boolean; close: () => void }) {
  const id = useId();
  const folded = useSyncExternalStore(onFoldedChange, readFolded, () => "").split("|");
  const current = NAV_GROUPS.find((g) => g.links.some((l) => matches(path, l.href)))?.label;
  // Short screens: the one open section, starting with the current page's
  const [picked, setPicked] = useState<string | null>(current ?? null);

  return NAV_GROUPS.map((group, i) => {
    const folds = group.section === "group";
    const shown = !folds || (compact ? picked === group.label : !folded.includes(group.label));
    return (
      <div key={group.label} role="group" aria-label={group.label} className={`sidebar-${group.section}`}>
        {folds && (
          <button
            type="button"
            className="sidebar-heading"
            aria-expanded={shown}
            aria-controls={`${id}-${i}`}
            data-current={current === group.label || undefined}
            onClick={() => (compact ? setPicked(shown ? null : group.label) : toggleFolded(group.label))}
          >
            {group.label}
            <span aria-hidden="true" />
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
        <div id={`${id}-${i}`} hidden={!shown}>
          {group.links.map((l) => (
            <Link key={l.href} href={l.href} className="sidebar-link" onClick={close} aria-current={matches(path, l.href) ? "page" : undefined}>
              {l.icon}
              <span>{l.label}</span>
            </Link>
          ))}
        </div>
      </div>
    );
  });
}

export default function SiteSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const compact = useSyncExternalStore(onShortChange, () => window.matchMedia(SHORT).matches, () => false);
  const more = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const menuId = useId();
  const close = () => setOpen(false);

  // Phone menu: focus moves into it, and Escape or a wider window closes it
  useEffect(() => {
    if (!open) return;
    const phone = window.matchMedia("(max-width: 767px)");
    const dismiss = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      dismiss();
      more.current?.focus();
    };
    drawer.current?.querySelector<HTMLElement>(".sidebar-close")?.focus({ preventScroll: true });
    phone.addEventListener("change", dismiss);
    document.addEventListener("keydown", onKey);
    return () => {
      phone.removeEventListener("change", dismiss);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <nav className="phone-bar" aria-label="Main pages">
        {PHONE_LINKS.map((l) => (
          <Link key={l.href} href={l.href} onClick={close} aria-current={matches(pathname, l.href) ? "page" : undefined}>
            {l.icon}
            <span>{l.label}</span>
          </Link>
        ))}
        <button ref={more} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={menuId}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span>More</span>
        </button>
      </nav>

      {open && <div className="sidebar-overlay md:hidden" onClick={close} aria-hidden="true" />}

      <aside ref={drawer} id={menuId} className={`sidebar ${open ? "sidebar-open" : ""}`} aria-label="Site menu">
        <div className="sidebar-masthead">
          <Link href="/" className="sidebar-brand" onClick={close}>
            <svg viewBox="0 0 36 38" width="33" height="35" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M18 2 33 8l-2 14Q28 30 18 36 8 30 5 22L3 8Z" fill="#32250f" />
              <path d="M18 5 30 10l-2 11q-2 6-10 11Q10 27 8 21L6 10Z" strokeOpacity=".45" />
              <path d="m18 7 2.5 8L28 17l-7.5 2.5L18 29l-2.5-9.5L8 17l7.5-2Z" fill="currentColor" stroke="none" />
            </svg>
            <span>
              WoW Forever <small>Tracker</small>
            </span>
          </Link>
          <button type="button" className="sidebar-close" aria-label="Close menu" onClick={() => { close(); more.current?.focus(); }}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <nav className="sidebar-nav" aria-label="Site pages">
          <SidebarLinks key={compact ? pathname : "tall"} path={pathname} compact={compact} close={close} />
        </nav>
      </aside>
    </>
  );
}
