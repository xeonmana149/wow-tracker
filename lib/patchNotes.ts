// Blizzard's dated hotfix list, read into notes a chart can use (2026-12-24,
// from the site review). Pure; lib/gameUpdates.ts fetches it.

export type PatchNote = { path: string[]; text: string }; // path: Dungeons and Raids > The Barrow Deeps > Chillhowl
export type GameUpdate = { date: string; url: string; notes: PatchNote[]; announced?: string }; // date: YYYY-MM-DD, Blizzard's (US)
// What a chart shows for one update: the notes that matter there
export type UpdateMark = { date: string; url: string; total: number; notes: PatchNote[]; announced?: string };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));
const tidy = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

export function isoDate(month: string, day: string, year: string): string | null {
  const m = MONTHS.indexOf(month.toLowerCase());
  return m < 0 ? null : `${year}-${String(m + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function parseHotfixes(html: string, url: string): GameUpdate[] {
  const from = html.indexOf('<section class="blog">');
  const body = html.slice(Math.max(0, from), from < 0 ? undefined : (html.indexOf("</section>", from) + 1 || undefined));
  const out: GameUpdate[] = [];
  let now: GameUpdate | null = null;
  let section = "";
  // One entry per open <li>: its own text, and whether it heads a list
  let open: { text: string; heading: string | null }[] = [];
  const emit = (text: string) => {
    if (now && text && !/^developers?[’'‘]?s?[’']? notes?/i.test(text)) now.notes.push({ path: [section, ...open.slice(0, -1).flatMap((o) => (o.heading ? [o.heading] : []))].filter(Boolean), text });
  };
  let para: string | null = null;
  for (const t of body.split(/(<[^>]+>)/)) {
    const tag = /^<(\/?)(p|h[1-6]|ul|ol|li)\b/i.exec(t);
    const li = open.at(-1);
    if (!tag) {
      if (li) li.text += t;
      else if (para !== null) para += t;
      continue;
    }
    const [, close, name] = [tag[0], tag[1] === "/", tag[2].toLowerCase()];
    if (name === "li") {
      if (!close) open.push({ text: "", heading: null });
      else if (li) {
        if (li.heading === null) emit(tidy(li.text));
        open.pop();
      }
    } else if (name === "ul" || name === "ol") {
      if (close || !li || li.heading !== null) continue;
      // "<strong>Warrior</strong><ul>" heads its list; a full sentence is a
      // note of its own, with a developers' comment under it
      const text = tidy(li.text);
      if (/<strong/i.test(li.text) && !/[.!]$/.test(text)) li.heading = text.replace(/:$/, "");
      else {
        emit(text);
        li.heading = "";
      }
    } else if (!li) {
      if (!close) para = "";
      else if (para !== null) {
        const text = tidy(para);
        para = null;
        const d = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text);
        const date = d && isoDate(d[1], d[2], d[3]);
        if (date) {
          now = { date, url, notes: [] };
          section = "";
          open = [];
          out.push(now);
        } else if (text && text.length < 60) section = text.replace(/:$/, "");
      }
    }
  }
  return out.filter((u) => u.notes.length).sort((a, b) => a.date.localeCompare(b.date));
}

const flat = (s: string) => ` ${s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
const has = (hay: string, name: string) => {
  const n = flat(name).trim();
  return n.length > 2 && (hay.includes(` ${n} `) || hay.includes(` ${n}s `));
};

// Notes naming this item. Capitals count, and a longer name doesn't: "Dark
// Iron Ore" isn't Iron Ore, "Runecloth Bandage" isn't Runecloth
export function naming(u: GameUpdate, item: string): PatchNote[] {
  const plain = (s: string) => s.replace(/[’‘]/g, "'");
  const name = plain(item).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (item.length < 4) return [];
  const re = new RegExp(`(?:^|[^A-Za-z'])${name}(?:s|es)?(?![A-Za-z'-]| (?:of (?:the )?)?[A-Z])`, "g");
  const names = (text: string) =>
    [...plain(text).matchAll(re)].some((m) => {
      const before = plain(text).slice(0, m.index + (/^[^A-Za-z']/.test(m[0]) ? 1 : 0));
      // A capital right before it is part of a longer name, unless it's only
      // the sentence's first word ("Fixed", "The")
      const word = /(?:^|\s)([A-Z][\w'-]*) $/.exec(before);
      return !word || (/^(?:\w{3,}ed|The|An?|All|New|Each|Some|Both|While)$/.test(word[1]) && /(?:^|[.!?:] )[A-Z][\w'-]* $/.test(before));
    });
  // Abilities and boss attacks share names with items (Hurricane, Blight), so
  // there a note has to be about the item itself
  return u.notes.filter((n) => {
    const top = n.path[0] ?? "";
    if (/^(class|race|legacy|player versus)/i.test(top)) return false;
    if (/^(dungeon|enem|npc|spell)/i.test(top) && !(item.includes(" ") && /\b(drops?|loot|looted|rewards?|sells?|sold|vendors?|contains?|quest item)\b/i.test(n.text))) return false;
    return [...n.path, n.text].some(names);
  });
}

// Notes under Classes about this one, and notes about a place (`not`: its other wings)
export function aboutClass(u: GameUpdate, cls: string | null): PatchNote[] {
  return !cls ? [] : u.notes.filter((n) => /^class/i.test(n.path[0] ?? "") && (has(flat(n.path.slice(1).join(" ")), cls) || (n.path.length === 1 && has(flat(n.text), cls))));
}
export function aboutPlace(u: GameUpdate, places: string[], not: string[] = []): PatchNote[] {
  return u.notes.filter((n) => {
    if (/^class/i.test(n.path[0] ?? "")) return false;
    const where = flat([...n.path.slice(1), n.path.length < 2 ? n.text : ""].join(" "));
    return places.some((p) => has(where, p.replace(/^the /i, ""))) && !not.some((p) => has(where, p));
  });
}

export const mark = (u: GameUpdate, notes: PatchNote[]): UpdateMark => ({ date: u.date, url: u.url, total: u.notes.length, notes, ...(u.announced ? { announced: u.announced } : {}) });
// The updates that touched a player's class or a place, for the Performance page
export type RunUpdate = { date: string; url: string; announced?: string; cls: number; place: number; bosses: string[]; notes: PatchNote[] };
export function runUpdates(list: GameUpdate[], cls: string | null, places: string[], not: string[]): RunUpdate[] {
  return list.flatMap((u) => {
    const a = aboutClass(u, cls);
    const b = aboutPlace(u, places, not);
    if (!a.length && !b.length) return [];
    return [{ date: u.date, url: u.url, ...(u.announced ? { announced: u.announced } : {}), cls: a.length, place: b.length, bosses: [...new Set(b.flatMap((n) => n.path.slice(2)))], notes: [...a, ...b] }];
  });
}
export const unixDay = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (date: string) => `${SHORT[+date.slice(5, 7) - 1]} ${+date.slice(8)}`;
// The day it was in the US, where Blizzard's dates are from
export const usDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
