"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Script from "next/script";
import {
  LEFT_SLOTS as LEFT,
  RIGHT_SLOTS as RIGHT,
  BOTTOM_SLOTS as BOTTOM,
  TOTAL_SLOTS,
  COSMETIC_SLOTS,
} from "../../../lib/gear";
import { RACE_FACTION } from "../../../lib/options";
import { classIcon, iconUrl } from "../../../lib/icons";
import { supabase } from "../../../lib/supabase";
import { RUN_CLASS_COLORS as CLASS_COLORS } from "../../../lib/runs";
import { addToPreBis, addToWishlist } from "../../../lib/itemLists";
import CharacterRender from "./CharacterRender";
import { isCraftedByLine, isEquipLine, isUseLine, renderTooltipLine } from "../../../lib/tooltip";
import { TitleLine } from "../../TitledName";
import type { EnchantRow } from "../../../lib/enchantTypes";
import { useEnchants } from "./enchantData";

type Item = {
  slot: string;
  item_name: string | null;
  item_link: string | null;
  // The shared item database's own id for this item, parsed by the addon
  // straight out of the item link (see importLogic.ts) - present on
  // anything synced since item_id was added, null on older rows that
  // haven't been re-synced yet. This is what lets "Add to Wishlist"/"Add to
  // Pre-BiS" work directly off an equipped item, and is the same id the
  // Items page (ItemSearch.tsx) uses, instead of equipped gear carrying its
  // own disconnected copy of an item's identity.
  item_id: number | null;
  item_quality: string | null;
  item_icon: string | null;
  tooltip: string[] | null;
};

// A plain stroke-only glyph per slot, standing in for the game's own
// paperdoll silhouette until something's equipped there - same visual
// language as the icon set already used elsewhere on the site (a bare svg
// wrapper, a handful of line paths), not a photo-real Blizzard texture,
// since we only have access to item icons (via the CDN below), not the
// client's own UI-PaperDoll-Slot-* art.
function SlotGlyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="60%"
      height="60%"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="text-neutral-600"
    >
      {children}
    </svg>
  );
}

const SLOT_ICONS: Record<string, ReactNode> = {
  Head: (
    <SlotGlyph>
      <path d="M5 13a7 7 0 0 1 14 0v3a2 2 0 0 1-2 2h-1v-3H8v3H7a2 2 0 0 1-2-2z" />
      <path d="M5 13h14" />
    </SlotGlyph>
  ),
  Neck: (
    <SlotGlyph>
      <path d="M6 4c0 4 2.5 7 6 7s6-3 6-7" />
      <circle cx="12" cy="15" r="3" />
    </SlotGlyph>
  ),
  Shoulders: (
    <SlotGlyph>
      <path d="M3 12a4 4 0 0 1 8 0v3H3z" />
      <path d="M13 12a4 4 0 0 1 8 0v3h-8z" />
    </SlotGlyph>
  ),
  Back: (
    <SlotGlyph>
      <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
    </SlotGlyph>
  ),
  Chest: (
    <SlotGlyph>
      <path d="M8 4l4 2 4-2 3 4-2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9l-2-2z" />
    </SlotGlyph>
  ),
  Shirt: (
    <SlotGlyph>
      <path d="M9 4h6l5 3-2 4-2-1v10H8V10l-2 1-2-4z" />
    </SlotGlyph>
  ),
  Tabard: (
    <SlotGlyph>
      <path d="M7 4h10v13l-5 3-5-3z" />
      <path d="M12 8v6M9.5 11h5" />
    </SlotGlyph>
  ),
  Wrists: (
    <SlotGlyph>
      <rect x="5" y="9" width="14" height="6" rx="2" />
    </SlotGlyph>
  ),
  Hands: (
    <SlotGlyph>
      <path d="M8 12V6a1.5 1.5 0 0 1 3 0v5" />
      <path d="M11 11V5a1.5 1.5 0 0 1 3 0v6" />
      <path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v7" />
      <path d="M8 12l-1.5 1a2 2 0 0 0-.9 2.4L7 19a3 3 0 0 0 3 2h4a3 3 0 0 0 3-2l1-4v-2" />
    </SlotGlyph>
  ),
  Waist: (
    <SlotGlyph>
      <rect x="3" y="10" width="18" height="4" rx="1" />
      <rect x="10" y="9" width="4" height="6" rx="1" />
    </SlotGlyph>
  ),
  Legs: (
    <SlotGlyph>
      <path d="M9 3h6l1 9-1 9h-3l-1-8-1 8H7l1-9z" />
    </SlotGlyph>
  ),
  Feet: (
    <SlotGlyph>
      <path d="M9 3v9l-4 3.5c-1 1-.5 2.5.8 2.5H19a1 1 0 0 0 1-1c0-2-1.5-3-3-3.5l-3-1V3z" />
    </SlotGlyph>
  ),
  "Ring 1": (
    <SlotGlyph>
      <circle cx="12" cy="15" r="5" />
      <path d="M9.5 10 11 5h2l1.5 5" />
    </SlotGlyph>
  ),
  "Ring 2": (
    <SlotGlyph>
      <circle cx="12" cy="15" r="5" />
      <path d="M9.5 10 11 5h2l1.5 5" />
    </SlotGlyph>
  ),
  "Trinket 1": (
    <SlotGlyph>
      <circle cx="12" cy="13" r="6" />
      <path d="M12 3v4" />
    </SlotGlyph>
  ),
  "Trinket 2": (
    <SlotGlyph>
      <circle cx="12" cy="13" r="6" />
      <path d="M12 3v4" />
    </SlotGlyph>
  ),
  "Main Hand": (
    <SlotGlyph>
      <path d="M6.5 17.5 17 7" />
      <path d="M14 4l6 6-3 3-6-6z" />
      <path d="M5 19l1.5-1.5" />
    </SlotGlyph>
  ),
  "Off Hand": (
    <SlotGlyph>
      <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
      <path d="M12 3v18" />
    </SlotGlyph>
  ),
  "Ranged / Relic": (
    <SlotGlyph>
      <path d="M6 3c6 3 6 15 0 18" />
      <path d="M6 3v18" />
      <path d="M6 12h12" />
    </SlotGlyph>
  ),
};

// Small "+ Wishlist" / "+ Pre-BiS" action row shown at the bottom of an
// equipped item's tooltip - the exact same character_wishlist/
// character_prebis tables and lib/itemLists.ts helpers the Items page uses,
// so adding an item works identically whichever page you clicked it from.
// Only rendered for the character's own owner (same isOwner gate
// WishlistCard.tsx already uses) and only when this row has a real item_id
// to link (older un-resynced rows don't have one yet).
function GearItemActions({
  itemId,
  itemName,
  slot,
  characterId,
}: {
  itemId: number;
  itemName: string;
  slot: string;
  characterId: string;
}) {
  const [status, setStatus] = useState<{ wishlist?: string; prebis?: string }>({});

  async function handleWishlist() {
    setStatus((s) => ({ ...s, wishlist: "Adding..." }));
    const result = await addToWishlist(supabase, { characterId, itemId, itemName });
    setStatus((s) => ({ ...s, wishlist: result.ok ? "Added!" : result.message }));
  }

  async function handlePreBis() {
    setStatus((s) => ({ ...s, prebis: "Adding..." }));
    const result = await addToPreBis(supabase, { characterId, itemId, slot });
    setStatus((s) => ({ ...s, prebis: result.ok ? "Added!" : result.message }));
  }

  return (
    <div className="mt-2 flex flex-col gap-1 border-t border-neutral-700 pt-1.5 text-xs">
      <div className="flex gap-2">
        <button type="button" onClick={handleWishlist} className="rounded bg-red-700 px-1.5 py-0.5">
          + Wishlist
        </button>
        <button type="button" onClick={handlePreBis} className="rounded bg-red-700 px-1.5 py-0.5">
          + Pre-BiS
        </button>
      </div>
      {status.wishlist && <span className="text-gray-400">Wishlist: {status.wishlist}</span>}
      {status.prebis && <span className="text-gray-400">Pre-BiS: {status.prebis}</span>}
    </div>
  );
}

function ItemTooltip({
  entry,
  isOwner,
  characterId,
  weak,
}: {
  entry: Item;
  isOwner: boolean;
  characterId: string;
  weak?: { requiredLevel: number; characterLevel: number };
}) {
  const color = entry.item_quality ? `#${entry.item_quality}` : "#ffffff";
  const lines = entry.tooltip ?? [];

  return (
    <div
      className="absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-xs -translate-x-1/2 rounded-md p-3 text-left text-sm shadow-lg"
      style={{
        background: "linear-gradient(180deg, #0c0c14, #000005)",
        border: "1px solid #c8aa6e",
      }}
    >
      <div className="font-semibold" style={{ color }}>
        {entry.item_name}
      </div>
      {lines
        .filter((line) => line !== entry.item_name)
        .map((line, i) => (
          <div
            key={i}
            className={
              isCraftedByLine(line) || isEquipLine(line) || isUseLine(line)
                ? "text-[#1eff00]"
                : "text-gray-300"
            }
          >
            {renderTooltipLine(line)}
          </div>
        ))}
      {weak && (
        <div className="mt-2 border-t border-neutral-700 pt-1.5 text-xs text-red-400">
          ⚠ Requires level {weak.requiredLevel} - well behind your character level (
          {weak.characterLevel}). Recommended to upgrade.
        </div>
      )}
      {isOwner && entry.item_id != null && entry.item_name && (
        <GearItemActions
          itemId={entry.item_id}
          itemName={entry.item_name}
          slot={entry.slot}
          characterId={characterId}
        />
      )}
    </div>
  );
}

// Wowhead's tooltip for an equipped item (2026-12-09, "switch equipped gear
// to wowhead tooltips"). The link carries the enchant and bonus ids (a "of
// the Tiger" suffix is a bonus id), so Wowhead shows the item as worn:
// |Hitem:id:enchant:gem1:gem2:gem3:gem4:suffix:unique:level:spec:mask:context:numBonus:bonus...|h
function wowheadData(itemId: number, link: string | null) {
  const parts = [`item=${itemId}`, "domain=forever"];
  const f = link?.match(/\|Hitem:([^|]*)\|/)?.[1].split(":");
  if (f) {
    if (f[1]) parts.push(`ench=${f[1]}`);
    const gems = f.slice(2, 6).filter(Boolean);
    if (gems.length) parts.push(`gems=${gems.join(":")}`);
    if (f[8]) parts.push(`lvl=${f[8]}`);
    const n = Number(f[12] || 0);
    const bonus = f.slice(13, 13 + n).filter(Boolean);
    if (bonus.length) parts.push(`bonus=${bonus.join(":")}`);
  }
  return parts.join("&");
}

// What's left of the site's own tooltip once Wowhead shows the item: the
// "behind your level" warning and the owner's + Wishlist / + Pre-BiS buttons.
// Sits below the slot so it doesn't cover Wowhead's tooltip.
function GearExtras({
  entry,
  isOwner,
  characterId,
  weak,
  enchant,
}: {
  entry: Item;
  isOwner: boolean;
  characterId: string;
  weak?: { requiredLevel: number; characterLevel: number };
  enchant: Enchanted | null;
}) {
  const actions = isOwner && entry.item_id != null && entry.item_name;
  if (!weak && !actions && !enchant) return null;
  // The outer columns open inwards, so nothing leaves the screen
  const side = LEFT.includes(entry.slot) ? "left-0" : RIGHT.includes(entry.slot) ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <div className={`absolute top-full z-50 w-max max-w-[13rem] pt-1 sm:max-w-xs ${side}`}>
      <div
        className="rounded-md px-3 py-2 text-left text-sm shadow-lg"
        style={{ background: "linear-gradient(180deg, #0c0c14, #000005)", border: "1px solid #c8aa6e" }}
      >
        {enchant && (
          <div className="text-xs">
            <span className="text-gray-400">Enchant: </span>
            <b className={enchant.mark === "missing" ? "text-red-300" : "text-[#1eff00]"}>{enchant.text}</b>
            {enchant.better && <span className="block text-amber-200">Best for the spec: {enchant.better}</span>}
          </div>
        )}
        {weak && (
          <div className="text-xs text-red-400">
            ⚠ Requires level {weak.requiredLevel} - well behind your character level ({weak.characterLevel}). Recommended to
            upgrade.
          </div>
        )}
        {actions && (
          <GearItemActions itemId={entry.item_id!} itemName={entry.item_name!} slot={entry.slot} characterId={characterId} />
        )}
      </div>
    </div>
  );
}

// The mark on a slot's corner for its enchant, and what to say about it on
// hover. Whether it has one comes from the item itself; how good it is comes
// with /api/enchants (level 60 only). Slots most raiders leave bare, and
// ones that take no enchant, get no mark.
const ENCHANT_MARK = {
  on: ["\u2726", "border-green-300 bg-green-800 text-green-50"],
  weaker: ["\u2191", "border-amber-300 bg-amber-800 text-amber-50"],
  missing: ["!", "border-red-300 bg-red-800 text-red-50"],
} as const;
type Enchanted = { mark: keyof typeof ENCHANT_MARK; text: string; better: string | null };

function slotEnchant(rows: EnchantRow[] | undefined, slot: string, entry: Item | undefined): Enchanted | null {
  if (!entry?.item_name) return null;
  const row = rows?.find((r) => r.slot === slot && r.item.id === entry.item_id);
  const has = /item:\d+:[1-9]\d*:/.test(entry.item_link ?? "");
  if (!has) return row && row.status === "missing" && !row.optional ? { mark: "missing", text: "No enchant", better: row.best.label } : null;
  const line = entry.tooltip?.find((l) => /^Enchanted: /.test(l))?.replace(/^Enchanted: /, "");
  const text = row?.now?.label ?? line ?? "Enchanted";
  return row?.status === "weaker" ? { mark: "weaker", text, better: row.best.label } : { mark: "on", text, better: null };
}

function EmptySlotTooltip({ slot }: { slot: string }) {
  return (
    <div
      className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max -translate-x-1/2 rounded-md px-3 py-1.5 text-sm shadow-lg"
      style={{
        background: "linear-gradient(180deg, #0c0c14, #000005)",
        border: "1px solid #c8aa6e",
      }}
    >
      <span className="text-white">{slot}</span> <span className="text-gray-500">(empty)</span>
    </div>
  );
}

// A single equipment socket. Empty, it shows a dim glyph for that slot type
// (the closest we can get to the game's own paperdoll silhouettes, since we
// only have item icons to draw from, not the client's UI-PaperDoll-Slot-*
// art). Equipped, the item's own icon fills the entire socket edge-to-edge
// - same as the game, where the icon replaces the slot outline rather than
// sitting inside it - with the item-quality color taking over the frame.
function Tile({
  slot,
  entry,
  isOwner,
  characterId,
  weak,
  enchant,
}: {
  enchant: Enchanted | null;
  slot: string;
  entry: Item | undefined;
  isOwner: boolean;
  characterId: string;
  weak?: { requiredLevel: number; characterLevel: number };
}) {
  const hasItem = !!entry?.item_name;
  const color = entry?.item_quality ? `#${entry.item_quality}` : null;
  const flagged = hasItem && !!weak;
  const wowhead = hasItem && entry?.item_id != null;
  const box = (
    <div
        className="gear-slot flex h-14 w-14 items-center justify-center overflow-hidden sm:h-16 sm:w-16"
        style={hasItem ? ({ "--slot-quality": color ?? "#9d9d9d" } as CSSProperties) : undefined}
        data-filled={hasItem || undefined}
      >
        {hasItem ? (
          // "unknown_": art too new for Wowhead to have a picture of
          entry?.item_icon && !entry.item_icon.includes("/unknown_") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={entry.item_icon}
              alt={entry.item_name ?? ""}
              draggable={false}
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <span
              className="line-clamp-3 px-1 text-center text-[10px] font-semibold leading-tight"
              style={{ color: color ?? "white" }}
            >
              {entry.item_name}
            </span>
          )
        ) : (
          SLOT_ICONS[slot] ?? <span className="text-[10px] text-gray-500">{slot}</span>
        )}
      </div>
  );

  return (
    <div className="group relative">
      {wowhead ? (
        // A Wowhead link, since its script only gives links tooltips; a
        // click opens the item's page on this site (sources, AH prices)
        <a
          href={`https://www.wowhead.com/forever/item=${entry!.item_id}`}
          data-wowhead={wowheadData(entry!.item_id!, entry!.item_link)}
          onClick={(e) => {
            e.preventDefault();
            window.open(`/auction/item/${entry!.item_id}`, "_blank", "noreferrer");
          }}
          className="block"
        >
          {box}
        </a>
      ) : (
        box
      )}

      {enchant && (
        <span
          role="img"
          aria-label={`${slot}: ${enchant.text}${enchant.better ? `, best is ${enchant.better}` : ""}`}
          className={`pointer-events-none absolute -left-1.5 -top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full border text-xs font-bold leading-none shadow ${ENCHANT_MARK[enchant.mark][1]}`}
        >
          {ENCHANT_MARK[enchant.mark][0]}
        </span>
      )}

      {flagged && (
        // Replaces the old red ring + "!" badge (2026-10-02). Slot, icon
        // and its quality-colored border all stay completely normal - this
        // is purely a decorative overlay drawn on top, intentionally much
        // bigger than the slot, NOT sized to make its own transparent
        // window line up with the slot's edges. That pixel-matching
        // approach (several rounds of it) kept shrinking the apparent
        // artwork down to the slot's own tiny size and fighting the slot's
        // quality outline - wrong model entirely. This just centers the
        // whole asset over the slot at a fixed oversized scale: the gold
        // frame reads as surrounding the icon, the arrow badge pokes out
        // above/right, and the banner hangs below into the gap before the
        // next slot (gap-4 below gives it room - some overlap is fine).
        <img
          src="/gear-icons/recommended-upgrade.png"
          alt=""
          aria-label={`${slot} is well behind your level - recommended to upgrade`}
          title="Recommended to upgrade"
          draggable={false}
          className="upgrade-overlay pointer-events-none absolute z-10 max-w-none"
          style={{
            // max-w-none above (and maxWidth here, belt-and-suspenders)
            // override Tailwind Preflight's global `img { max-width: 100% }`
            // reset, which was silently capping this at the tile's own
            // width no matter what we set `width` to - that's what made
            // the banner look like it was pasted onto the icon instead of
            // hanging below it: the whole asset was being squashed back
            // down to tile size (2026-10-02, "the overlay is sitting in
            // the middle of the item icon").
            width: "165%",
            maxWidth: "165%",
            height: "auto",
            left: "50%",
            top: "50%",
            // The resting transform (translate + scale) lives in theme.css's
            // .upgrade-overlay rule, not here, specifically so the hover
            // state in theme.css CAN override it - an inline `transform`
            // here would always beat any stylesheet rule, hover included,
            // no matter how specific (2026-10-02, glow + lift on hover).
          }}
        />
      )}

      <div
        className={`invisible opacity-0 group-hover:visible group-hover:opacity-100 ${
          hasItem ? "" : "pointer-events-none"
        }`}
      >
        {wowhead ? (
          <GearExtras entry={entry as Item} isOwner={isOwner} characterId={characterId} weak={weak} enchant={enchant} />
        ) : hasItem ? (
          <ItemTooltip entry={entry as Item} isOwner={isOwner} characterId={characterId} weak={weak} />
        ) : (
          <EmptySlotTooltip slot={slot} />
        )}
      </div>
    </div>
  );
}

export default function GearCard({
  items,
  characterName,
  title,
  rankName,
  rankNumber,
  race,
  charClass,
  level,
  characterId,
  ownerId,
  weakSlots,
  render,
  renderBackground,
  renderBox,
}: {
  items: Item[];
  characterName: string;
  // The title worn in game ("Sergeant {name}") and the PvP rank (2026-12-04)
  title?: string | null;
  rankName?: string | null;
  rankNumber?: number | null;
  race: string;
  charClass: string;
  level: number;
  characterId: string;
  ownerId: string;
  // Slots flagged by whatsNext()'s gear-upgrade check (lib/progress.ts) as
  // sitting well below the character's level, from a real scanned
  // requirement - not guessed. Optional so any other caller of this card
  // doesn't need to know about it.
  weakSlots?: Record<string, { requiredLevel: number; characterLevel: number }>;
  // The character's picture from the Forever armory (lib/armory.ts), shown
  // between the slot columns like the game's character window
  render?: string | null;
  renderBackground?: string | null;
  // Where the character is in that picture, sword and all (lib/armory.ts)
  renderBox?: { x: number; y: number; w: number; h: number } | null;
}) {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setIsOwner(data.user?.id === ownerId));
  }, [ownerId]);
  const bySlot: Record<string, Item> = {};
  for (const i of items) {
    // The game hadn't loaded this item's name when the addon read it (a
    // brand-new Forever item no one has synced yet) - still show its icon
    bySlot[i.slot] = !i.item_name && i.item_icon ? { ...i, item_name: "Unknown item - shows next sync" } : i;
  }

  const filled = Object.values(bySlot).filter((i) => i.item_name && !COSMETIC_SLOTS.includes(i.slot)).length;
  const faction = RACE_FACTION[race];
  const emblem = classIcon(charClass);

  const rows = useEnchants()?.view?.rows;
  const enchants = new Map([...LEFT, ...RIGHT, ...BOTTOM].flatMap((slot) => { const e = slotEnchant(rows, slot, bySlot[slot]); return e ? [[slot, e] as const] : []; }));

  function renderTile(slot: string) {
    return (
      <Tile
        key={slot}
        slot={slot}
        entry={bySlot[slot]}
        isOwner={isOwner}
        characterId={characterId}
        weak={weakSlots?.[slot]}
        enchant={enchants.get(slot) ?? null}
      />
    );
  }

  return (
    <section className="rounded bg-neutral-800 p-4">
      <Script id="wowhead-tooltip-config" strategy="afterInteractive">
        {`window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false };`}
      </Script>
      <Script src="https://wow.zamimg.com/js/tooltips.js" strategy="afterInteractive" />
      <h2 className="font-bold">Equipped Gear</h2>

      <div className="mt-4 flex items-stretch justify-center gap-2 sm:gap-3">
        {/* gap-6, up from gap-4 (2026-10-02, "slots are still very tightly
            packed vertically... makes the special frame feel cramped") -
            gives the Recommended Upgrade banner real breathing room below a
            flagged slot instead of almost touching the one beneath it. */}
        <div className="flex flex-col gap-6">{LEFT.map(renderTile)}</div>

        {render ? (
          <div
            className="relative flex min-w-0 flex-1 flex-col items-center overflow-hidden rounded bg-neutral-900 bg-cover bg-center px-1 py-3 text-center"
            style={renderBackground ? { backgroundImage: `linear-gradient(rgba(10,8,5,0.55), rgba(10,8,5,0.55)), url(${renderBackground})` } : undefined}
          >
            {/* Like the game's character window: name, level and class on
                top, the character filling the middle */}
            <TitleLine title={title} className="relative text-[10px]" />
            <div className="relative text-lg font-bold text-gray-100">{characterName}</div>
            <div className="relative text-sm">
              <span className="text-yellow-400">Level {level}</span>{" "}
              <span style={{ color: CLASS_COLORS[charClass] }}>{charClass}</span>
            </div>
            {rankName ? (
              <div className="relative text-xs text-red-300/90">
                {rankName} <span className="text-gray-400">· PvP rank {rankNumber}</span>
              </div>
            ) : null}
            <div className="relative min-h-[260px] w-full flex-1">
              <CharacterRender href={render} box={renderBox} name={characterName} className="absolute inset-0 h-full w-full" />
            </div>
            <div className="relative text-xs text-gray-300">
              {filled} / {TOTAL_SLOTS} slots equipped
            </div>
          </div>
        ) : (
        <div className="relative flex min-w-0 max-w-xs flex-1 flex-col items-center justify-center overflow-hidden rounded bg-neutral-900 p-3 text-center">
            {/* Large faded class emblem standing in for a character model -
                purely decorative, sits behind everything else in this panel. */}
            {emblem && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={iconUrl(emblem)}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full object-cover opacity-10 grayscale"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
            )}

            <TitleLine title={title} className="relative text-[10px]" />
            <div className="relative text-lg font-bold">{characterName}</div>
            <div className="relative mt-1 text-xs text-gray-400">
              Level {level} {race} {charClass}
            </div>
            {rankName ? (
              <div className="relative text-xs text-red-300/90">
                {rankName} <span className="text-gray-400">· PvP rank {rankNumber}</span>
              </div>
            ) : null}
            {faction && (
              <span
                className={`chip relative mt-2 ${
                  faction === "Alliance" ? "chip-alliance" : "chip-horde"
                }`}
              >
                {faction}
              </span>
            )}
            <div className="relative mt-6 text-2xl font-bold">
              {filled} / {TOTAL_SLOTS}
            </div>
            <div className="relative text-xs text-gray-400">slots equipped</div>
          </div>
        )}

        <div className="flex flex-col gap-6">{RIGHT.map(renderTile)}</div>
      </div>

      {/* gap-6, matching the left/right columns above - a flagged slot in
          this row (rings/trinkets) needs the same breathing room for the
          Recommended Upgrade banner (2026-10-02). */}
      <div className="mt-3 flex justify-center gap-6">{BOTTOM.map(renderTile)}</div>

      {/* In words too: a phone has no hover */}
      {enchants.size > 0 && (
        <ul className="mt-4 grid gap-x-6 gap-y-1 rounded bg-neutral-900/60 p-3 text-xs sm:grid-cols-2" aria-label="Enchants">
          {[...enchants].map(([slot, e]) => (
            <li key={slot} className="flex gap-2">
              <span className="w-20 shrink-0 text-gray-400">{slot}</span>
              <span className="min-w-0">
                <span className={e.mark === "missing" ? "text-red-300" : "text-[#1eff00]"}>{e.text}</span>
                {e.better && <span className="text-gray-400"> → {e.better}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-center text-xs text-gray-500">
        Filled in by importing your addon export. Hover a slot to see the item.
        <span className="mt-1 block">
          <b className="text-green-400">{ENCHANT_MARK.on[0]}</b> enchanted
          {level >= 60 && <> · <b className="text-amber-300">{ENCHANT_MARK.weaker[0]}</b> a better enchant exists · <b className="text-red-400">{ENCHANT_MARK.missing[0]}</b> no enchant</>}
        </span>
        {weakSlots && Object.keys(weakSlots).length > 0 && (
          <>
            {" "}
            <span className="text-red-400">⚠</span> marks a slot well behind your level.
          </>
        )}
      </p>
    </section>
  );
}