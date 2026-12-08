// Wowhead tooltip HTML (nether.wowhead.com/<game>/tooltip/item/<id>) turned
// into the plain lines the tracker addon scans in game, so the site's own
// parser (parseLiveTooltip, lib/items.ts) can read it. Used by
// scripts/refresh-items-wowhead.mts.

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

// Wowhead's tooltip HTML -> the lines the addon would scan in game: left
// and right text joined by two spaces, money as 2{gold} 16{silver}
export function tooltipLines(html: string): { lines: string[]; itemLevel: number | null } {
  const JOIN = "\u0001";
  let s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<div class="whtt-extra[\s\S]*?<\/div>/g, "")
    .replace(/<span class="money(gold|silver|copper)">(\d+)<\/span>/g, (_, kind, n) => `${n}{${kind}}`)
    .replace(/<\/td>\s*<th[^>]*>/g, JOIN)
    .replace(/<br\s*\/?>|<\/tr>|<\/table>|<table[^>]*>|<\/div>|<div[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "");
  s = decode(s);
  const lines = s
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim().replace(/\s*\u0001\s*/g, "  ").trim())
    .filter((l) => l && l !== "  ");
  let itemLevel: number | null = null;
  const out = lines.filter((l) => {
    const m = l.match(/^Item Level (\d+)$/);
    if (m) itemLevel = Number(m[1]);
    return !m;
  });
  return { lines: out, itemLevel };
}

