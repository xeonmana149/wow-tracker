import type { ReactNode } from "react";

// Shared between SiteNav (top bar) and SiteSidebar (2026-09-28 layout
// rework) - previously these icons/links lived only inside SiteNav.tsx;
// pulled out here so the sidebar can use the exact same icon set instead of
// a second, possibly-drifting copy.

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const shield = (
  <Icon>
    <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z" />
  </Icon>
);

const people = (
  <Icon>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <circle cx="17.5" cy="9" r="2.5" />
    <path d="M17 14.5a5 5 0 0 1 4.5 5" />
  </Icon>
);

const trophy = (
  <Icon>
    <path d="M7 4h10v4a5 5 0 0 1-10 0V4z" />
    <path d="M7 6H4v1a3 3 0 0 0 3 3" />
    <path d="M17 6h3v1a3 3 0 0 1-3 3" />
    <path d="M12 13v4" />
    <path d="M8 20h8" />
  </Icon>
);

const pick = (
  <Icon>
    <path d="M4 9c4-5 12-5 16 0" />
    <path d="M12 5.5V21" />
  </Icon>
);

const news = (
  <Icon>
    <path d="M4 5h13a1 1 0 0 1 1 1v13H6a2 2 0 0 1-2-2V5z" />
    <path d="M18 9h2v8a2 2 0 0 1-2 2" />
    <path d="M8 9h6" />
    <path d="M8 13h6" />
  </Icon>
);

const items = (
  <Icon>
    <path d="M4 10c0-3.9 3.6-7 8-7s8 3.1 8 7" />
    <rect x="4" y="10" width="16" height="9" rx="1.5" />
    <path d="M4 10h16" />
    <rect x="10.5" y="10" width="3" height="3.2" rx="0.6" />
  </Icon>
);

const medal = (
  <Icon>
    <circle cx="12" cy="15" r="5" />
    <path d="M8 11L6 3h12l-2 8" />
    <path d="M12 12.5l1 2.2 2.4.2-1.8 1.6.6 2.3-2.2-1.3-2.2 1.3.6-2.3-1.8-1.6 2.4-.2z" />
  </Icon>
);

// A little house/banner for the new Account page (2026-09-28) - distinct
// from the shield (Dashboard) and medal (Legacy Challenges) so all three
// read as different destinations at a glance.
const account = (
  <Icon>
    <path d="M4 10.5L12 4l8 6.5" />
    <path d="M5.5 9.5V20h13V9.5" />
    <path d="M9.5 20v-6h5v6" />
  </Icon>
);

// An open book for the Forever Encyclopedia (2026-12-09, moved here from
// Forever UI)
const book = (
  <Icon>
    <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2" />
    <path d="M12 6c2-1.5 5-2 8-2v14c-3 0-6 .5-8 2" />
    <path d="M12 6v14" />
  </Icon>
);

// A pair of scales for the Auction House pages.
const scales = (
  <Icon>
    <path d="M12 4v16" />
    <path d="M8 20h8" />
    <path d="M5 7h14" />
    <path d="M5 7l-3 6a3 3 0 0 0 6 0z" />
    <path d="M19 7l-3 6a3 3 0 0 0 6 0z" />
  </Icon>
);

// Crossed swords for Instance Runs (2026-12-03): dungeon and raid runs
// from the combat log.
const swords = (
  <Icon>
    <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
    <path d="M13 19l6-6" />
    <path d="M16 16l4 4" />
    <path d="M19 21l2-2" />
    <path d="M9.5 6.5L13 3h3v3l-3.5 3.5" />
    <path d="M5 14l4 4" />
    <path d="M7 17l-3 3" />
  </Icon>
);

// A calendar with a tick, for the Group Planner
const plan = (
  <Icon>
    <rect x="4" y="5" width="16" height="16" rx="2" />
    <path d="M4 10h16" />
    <path d="M8 3v4" />
    <path d="M16 3v4" />
    <path d="M9 15.5l2 2 4-4" />
  </Icon>
);

// A chest for the Collection Log
const chest = (
  <Icon>
    <path d="M3 11V9a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2" />
    <rect x="3" y="11" width="18" height="8" rx="1" />
    <path d="M10 11v3h4v-3" />
  </Icon>
);

// A flag for the weekly Competitions
const flag = (
  <Icon>
    <path d="M5 21V4" />
    <path d="M5 4h13l-3 4.5 3 4.5H5" />
  </Icon>
);

// A stack of coins for Gold Goals
const coins = (
  <Icon>
    <ellipse cx="12" cy="6" rx="7" ry="3" />
    <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
    <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
  </Icon>
);

// An anvil for Crafting Requests
const checklist = (
  <Icon>
    <path d="M5 6l1.5 1.5L9 5" />
    <path d="M5 13l1.5 1.5L9 12" />
    <path d="M12 6h7M12 13h7M5 19h14" />
  </Icon>
);

const helm = (
  <Icon>
    <path d="M5 20v-8a7 7 0 0 1 14 0v8h-5v-5l2-2H8l2 2v5z" />
    <path d="M12 5V3" />
  </Icon>
);
const anvil = (
  <Icon>
    <path d="M8 6h12a5 5 0 0 1-5 5v3H9v-3C6 11 4 9 3 7h5z" />
    <path d="M7 19h10l-2-5H9z" />
  </Icon>
);

// The menu's pages, also used by the search box. "quick" stays at the top
// with the pages pinned there (navStore.ts), which leave their own section,
// "group" sections fold, "footer" stays at the bottom (SiteSidebar.tsx).
type NavGroup = { section: "quick" | "group" | "footer"; label: string; links: { href: string; label: string; icon: ReactNode; words?: string }[] };
export const NAV_GROUPS: NavGroup[] = [
  {
    section: "quick",
    label: "Quick access",
    links: [
      { href: "/", label: "Dashboard", icon: shield },
      { href: "/gear", label: "Gear Planner", icon: helm, words: "pre-bis prebis bis loadouts gear sets wishlist enchants upgrades talent builds" },
    ],
  },
  {
    section: "group",
    label: "Raids & groups",
    links: [
      { href: "/runs", label: "Performance", icon: swords },
      { href: "/planner", label: "Group Planner", icon: plan },
      { href: "/wishlist", label: "Group Wishlist", icon: chest },
    ],
  },
  {
    section: "group",
    label: "Gold & crafting",
    links: [
      { href: "/auction", label: "Auction House", icon: scales },
      { href: "/farming", label: "Farming", icon: pick },
      { href: "/goals", label: "Gold Goals", icon: coins },
      { href: "/plans", label: "Plans", icon: checklist },
      { href: "/requests", label: "Crafting Requests", icon: anvil },
    ],
  },
  {
    section: "group",
    label: "Community",
    links: [
      { href: "/friends", label: "Friends", icon: people },
      { href: "/competitions", label: "Competitions", icon: flag },
      { href: "/leaderboards", label: "Leaderboards", icon: trophy },
      { href: "/recap", label: "Weekly Recap", icon: news },
    ],
  },
  {
    section: "group",
    label: "Library",
    links: [
      { href: "/collections", label: "Collection Log", icon: chest },
      { href: "/legacy", label: "Legacy", icon: medal },
      { href: "/items", label: "Items", icon: items },
      { href: "/encyclopedia", label: "Encyclopedia", icon: book },
    ],
  },
  {
    section: "footer",
    label: "More",
    links: [
      { href: "/news", label: "News", icon: news },
      { href: "/account", label: "Account", icon: account },
    ],
  },
];

// A pinned page's icon: its own, its section's, or a star
const star = (
  <Icon>
    <path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z" />
  </Icon>
);
export function iconFor(href: string): ReactNode {
  if (href.startsWith("/character/")) return people;
  const all = NAV_GROUPS.flatMap((g) => g.links).filter((l) => l.href !== "/" && (href === l.href || href.startsWith(`${l.href}/`)));
  return all.sort((a, b) => b.href.length - a.href.length)[0]?.icon ?? star;
}

// The five a phone keeps within thumb reach (SiteSidebar.tsx); More opens the rest.
export const PHONE_LINKS = [
  { href: "/", label: "Home", icon: shield },
  { href: "/planner", label: "Party", icon: people },
  { href: "/runs", label: "Runs", icon: swords },
  { href: "/auction", label: "Market", icon: scales },
];

// Pages the search box finds by name, with other words people might type.
export const SEARCH_PAGES: { href: string; label: string; words?: string }[] = [
  ...NAV_GROUPS.flatMap((g) => g.links.map((l) => ({ href: l.href, label: l.label, words: l.words }))),
  { href: "/leaderboards/parses", label: "Parse board", words: "warcraft logs ranking" },
  { href: "/collections/drops", label: "Rare drops", words: "loot history" },
  { href: "/auction/deals", label: "Auction deals", words: "flipping market" },
  { href: "/auction/crafting", label: "Crafting profits", words: "market" },
  { href: "/auction/shopping", label: "Shopping lists" },
  { href: "/auction/alerts", label: "Price alerts" },
  { href: "/auction/mine", label: "My auctions and gold", words: "undercut" },
  { href: "/talents", label: "Talent builds", words: "calculator planner spec" },
  { href: "/plans?tab=raid", label: "Raid consumables", words: "flasks elixirs food" },
  { href: "/items?tab=crafting", label: "Crafting directory", words: "professions who can craft" },
  { href: "/encyclopedia/dungeons", label: "Dungeons and raids" },
  { href: "/encyclopedia/professions", label: "Professions and recipes" },
  { href: "/encyclopedia/quests", label: "Quests" },
  { href: "/encyclopedia/armory", label: "Gear sets", words: "armory" },
  { href: "/encyclopedia/reputations", label: "Reputations", words: "factions" },
  { href: "/encyclopedia/trainers", label: "Trainers" },
  { href: "/recap/history", label: "Group history", words: "timeline hall of fame milestones records" },
  { href: "/competitions#bingo", label: "Group bingo", words: "weekly card goals" },
  { href: "/recap#mvp", label: "MVP of the week", words: "mvp player award best points" },
  { href: "/competitions#rivalries", label: "Rivalries", words: "challenge friend beat" },
  { href: "/account/cosmetics", label: "Cosmetics", words: "title frame name colour color unlock profile" },
  { href: "/labels", label: "What the labels mean", words: "forever recorded estimate classic old source confidence" },
  { href: "/compact", label: "Compact view", words: "second monitor small window" },
  { href: "/radio", label: "Azeroth Radio", words: "music" },
  { href: "/download", label: "Downloads", words: "tracker app addon install" },
];
