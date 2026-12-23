// Server-only. Game updates from Blizzard's own posts, as Wowhead's Forever
// Blue Tracker carries them: the running hotfix list, plus tuning announced
// for a date that isn't on it yet. Nothing here is typed in by hand.
import { BLUE_TRACKER_FEED, BLUE_TRACKER_REVALIDATE_SECONDS } from "./blueTracker";
import { isoDate, parseHotfixes, usDate, type GameUpdate } from "./patchNotes";

const HOTFIXES = "https://www.wowhead.com/forever/blue-tracker/news/us/24315281";
const read = async (url: string, revalidate: number) => {
  const res = await fetch(url, { headers: { "User-Agent": "WoWForeverTracker/1.0 (private friends planner)" }, next: { revalidate }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
};
const tag = (s: string, n: string) => (new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`).exec(s)?.[1] ?? "").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();

let kept: { at: number; list: GameUpdate[] } | null = null;

let asking: Promise<GameUpdate[]> | null = null;

// Up to today, oldest first. A chart never waits long for these: after 3
// seconds it draws without them, and the answer is there for the next page.
export async function gameUpdates(): Promise<GameUpdate[]> {
  if (!kept || Date.now() - kept.at > 30 * 60 * 1000) {
    asking ??= load().finally(() => (asking = null));
    await Promise.race([asking, new Promise((r) => setTimeout(r, 3000))]);
  }
  const today = usDate(new Date().toISOString());
  return (kept?.list ?? []).filter((u) => u.date <= today);
}

async function load(): Promise<GameUpdate[]> {
  try {
    // The same feed request the News page makes, so they share one answer
    const feed = await read(BLUE_TRACKER_FEED, BLUE_TRACKER_REVALIDATE_SECONDS).catch(() => "");
    const posts = feed.split("<item>").slice(1).map((c) => ({ title: tag(c, "title"), link: tag(c, "link"), at: Date.parse(tag(c, "pubDate")) }));
    // A new list may be started one day: follow whichever is newest
    const link = posts.find((p) => /hotfixes/i.test(p.title) && /\/news\/us\/\d+/.test(p.link))?.link ?? HOTFIXES;
    const lists = await Promise.all([...new Set([link, HOTFIXES])].map((u) => read(u, 3 * 3600).then((h) => parseHotfixes(h, u)).catch(() => [])));
    const by = new Map<string, GameUpdate>();
    for (const u of lists.flat()) if (!by.has(u.date)) by.set(u.date, u);
    for (const p of posts) {
      const m = /^(.*\b(?:tuning|adjustments?|changes)\b.*?)\s*[-–]\s*([A-Z][a-z]+) (\d{1,2})$/i.exec(p.title);
      if (!m || !p.at || !p.link.startsWith("https://")) continue;
      const date = isoDate(m[2], m[3], String(new Date(p.at).getUTCFullYear()));
      const title = m[1].replace(/^WoW:? Forever:? /i, "");
      // "Mage Tuning" is about mages, whatever the post goes on to say
      if (date && !by.has(date)) by.set(date, { date, url: p.link, announced: title, notes: [{ path: /raid|dungeon/i.test(title) ? ["Dungeons and Raids"] : ["Classes"], text: `${title} (announced)` }] });
    }
    const list = [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (list.length) kept = { at: Date.now(), list };
    return list.length ? list : kept?.list ?? [];
  } catch (e) {
    console.error("game updates:", String(e));
    return kept?.list ?? [];
  }
}
