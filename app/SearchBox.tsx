"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { iconUrlForFileId, wowIconUrl } from "../lib/icons";
import { avatarIconSrc, findAvatarIconOption } from "../lib/profileCustomization";
import { SEARCH_PAGES } from "./navLinks";

// The search box in the top bar: pages, characters, accounts, dungeons,
// bosses, recipes and items in one list (/api/search). The arrow keys move
// through it and Enter opens the picked one; with nothing picked, Enter
// searches the Items page.

type Place = { kind: string; name: string; sub: string | null; href: string };
type Found = {
  items: { id: number; name: string; quality_color: string | null; icon: number | null; icon_name: string | null; href: string }[];
  characters: { id: string; name: string; level: number; class: string; race: string }[];
  accounts: { id: string; display_name: string | null; avatar_icon: string | null }[];
  dungeons: Place[];
  bosses: Place[];
  recipes: Place[];
};
type Row = { key: string; group: string; href: string; label: string; sub?: string | null; color?: string; icon?: ReactNode };

function img(src: string) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="h-full w-full object-cover" />;
}

function rowsFor(query: string, found: Found | null): Row[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const rows: Row[] = SEARCH_PAGES.filter((p) => ` ${p.label} ${p.words ?? ""}`.toLowerCase().includes(` ${q}`))
    .slice(0, 4)
    .map((p) => ({ key: `page:${p.href}`, group: "Pages", href: p.href, label: p.label }));
  if (!found) return rows;
  for (const c of found.characters)
    rows.push({ key: `c:${c.id}`, group: "Characters", href: `/character/${c.id}`, label: c.name, sub: `Lv.${c.level} ${c.race} ${c.class}` });
  for (const a of found.accounts) {
    const pic = findAvatarIconOption(a.avatar_icon);
    const label = a.display_name ?? "Adventurer";
    rows.push({ key: `a:${a.id}`, group: "Accounts", href: `/account/${a.id}`, label, icon: pic ? img(avatarIconSrc(pic)) : label.charAt(0).toUpperCase() });
  }
  const places = (group: string, list: Place[], kind = false) =>
    list.forEach((p) => rows.push({ key: p.href + p.name, group, href: p.href, label: p.name, sub: kind ? [p.kind, p.sub].filter(Boolean).join(" · ") : p.sub }));
  places("Dungeons and raids", found.dungeons, true);
  places("Bosses", found.bosses);
  for (const it of found.items) {
    const src = iconUrlForFileId(it.icon) ?? (it.icon_name ? wowIconUrl(it.icon_name) : null);
    rows.push({ key: `i:${it.id}`, group: "Items", href: it.href, label: it.name, color: it.quality_color ? `#${it.quality_color}` : "#ffffff", icon: src ? img(src) : "" });
  }
  places("Recipes", found.recipes);
  return rows;
}

export default function SearchBox() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [result, setResult] = useState<{ q: string; found: Found | null } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const trimmed = query.trim();
  // Asked 200ms after typing stops; an answer to older text is dropped
  useEffect(() => {
    if (trimmed.length < 2) return;
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: stop.signal });
        const found = res.ok ? ((await res.json()) as Found) : null;
        if (!stop.signal.aborted) setResult({ q: trimmed, found });
      } catch {
        if (!stop.signal.aborted) setResult({ q: trimmed, found: null });
      }
    }, 200);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [trimmed]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  const searching = trimmed.length >= 2 && result?.q !== trimmed;
  const failed = !searching && result?.q === trimmed && !result.found;
  const rows = rowsFor(query, searching ? null : (result?.found ?? null));
  const show = open && trimmed.length >= 2;

  function go(href: string) {
    setOpen(false);
    setQuery("");
    setAt(-1);
    router.push(href);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (show && rows[at]) go(rows[at].href);
      else {
        setOpen(false);
        router.push(trimmed ? `/items?q=${encodeURIComponent(trimmed)}` : "/items");
      }
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && rows.length) {
      e.preventDefault();
      setOpen(true);
      const next = e.key === "ArrowDown" ? (at + 1) % rows.length : at <= 0 ? rows.length - 1 : at - 1;
      setAt(next);
      document.getElementById(`site-search-${next}`)?.scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <div ref={boxRef} className="nav-search-box relative">
      <div className="nav-search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search items, bosses, recipes, players..."
          className="nav-search-input"
          role="combobox"
          aria-label="Search the site"
          aria-expanded={show}
          aria-controls="site-search-list"
          aria-activedescendant={show && rows[at] ? `site-search-${at}` : undefined}
          autoComplete="off"
        />
      </div>

      {show && (
        <div className="absolute left-0 top-full z-40 mt-1 max-h-[60vh] w-full overflow-y-auto rounded-md border border-neutral-700 bg-neutral-900 shadow-xl sm:w-[380px]">
          <div id="site-search-list" role="listbox" aria-label="Search results">
            {rows.map((r, i) => (
              <div key={r.key} role="presentation">
                {r.group !== rows[i - 1]?.group && (
                  <p className={`px-3 pb-1 pt-2 text-xs font-semibold text-gray-400 ${i ? "border-t border-neutral-800" : ""}`} role="presentation">
                    {r.group}
                  </p>
                )}
                <button
                  id={`site-search-${i}`}
                  type="button"
                  role="option"
                  aria-selected={i === at}
                  tabIndex={-1}
                  onMouseMove={() => at !== i && setAt(i)}
                  onClick={() => go(r.href)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-white ${i === at ? "bg-neutral-800" : ""}`}
                >
                  {r.icon != null && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded border border-neutral-600 bg-neutral-800 text-xs">{r.icon}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate" style={{ color: r.color }}>
                    {r.label}
                  </span>
                  {r.sub && <span className="max-w-[45%] shrink-0 truncate text-xs text-gray-400">{r.sub}</span>}
                </button>
              </div>
            ))}
          </div>
          <p className="px-3 py-2 text-xs text-gray-400 empty:p-0" role="status">
            {searching ? "Searching..." : failed ? "The search didn't answer. Try again in a moment." : rows.length ? "" : `No matches for “${trimmed}”.`}
          </p>
          <div className="flex flex-wrap gap-x-4 border-t border-neutral-800 px-3 py-2 text-xs">
            <button type="button" onClick={() => go(`/items?q=${encodeURIComponent(trimmed)}`)} className="text-amber-400 hover:underline">
              All items
            </button>
            <button type="button" onClick={() => go(`/encyclopedia/search?q=${encodeURIComponent(trimmed)}`)} className="text-amber-400 hover:underline">
              Quests, NPCs and more
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
