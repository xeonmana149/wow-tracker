"use client";

import Script from "next/script";
import { splitItem, type FeedItem } from "../lib/activityItems";

// An activity post's text, with the item it names (equipped, looted,
// traded, bought or sold) as a link to the item's Wowhead Forever page.
// Hovering it shows Wowhead's tooltip.
export default function ActivityText({
  kind,
  text,
  items,
}: {
  kind: string;
  text: string;
  items: Map<string, FeedItem | null>;
}) {
  const parts = splitItem(kind, text);
  const item = parts ? items.get(parts[1]) : null;
  if (!parts || !item) return <>{text}</>;
  const [before, name, after] = parts;
  return (
    <>
      {before}
      <a
        href={`https://www.wowhead.com/forever/item=${item.id}`}
        data-wowhead={`item=${item.id}&domain=forever`}
        target="_blank"
        rel="noreferrer"
        className="font-semibold hover:underline"
        style={{ color: item.color ?? undefined }}
      >
        {item.icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.icon}
            alt=""
            width={14}
            height={14}
            loading="lazy"
            className="mr-1 inline-block rounded-sm border border-neutral-700 align-[-2px]"
          />
        ) : null}
        {name}
      </a>
      {after}
    </>
  );
}

// Wowhead's hover tooltips for those links (loaded once per page)
export function ItemTooltips() {
  return (
    <>
      <Script id="wowhead-tooltip-config" strategy="afterInteractive">
        {`window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false };`}
      </Script>
      <Script src="https://wow.zamimg.com/js/tooltips.js" strategy="afterInteractive" />
    </>
  );
}
