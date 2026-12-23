// Art for instances and bosses (2026-12-03, "replicate like this with the
// art" and "name and portrait of boss pull of wowhead"). These are the
// game's own Dungeon Journal pictures, which Wowhead hosts by name:
//   ui-ej-dungeonbutton-razorfendowns.png  (256x128, the instance tile)
//   ui-ej-boss-amnennar-the-coldbringer.png (128x64, the boss portrait)
// Forever's own instances and bosses (The Shaper's Terrace, Vitrix...) have
// none there, so every use layers a plain fallback underneath.

const JOURNAL = "https://wow.zamimg.com/images/wow/journal";

// "The Deadmines" -> "deadmines", "Razorfen Downs" -> "razorfendowns"
// Places the journal files under another name
const EJ_SLUG: Record<string, string> = {
  templeofatalhakkar: "sunkentemple",
  sunkentemple: "sunkentemple",
  stockade: "thestockade",
  stormwindstockade: "thestockade",
  onyxiaslair: "onyxia",
  // Halves of one map (lib/instanceWings.ts)
  stratholmelive: "stratholme",
  stratholmeundead: "stratholme",
  stratholmefull: "stratholme",
  diremauleast: "diremaul",
  diremaulwest: "diremaul",
  diremaulnorth: "diremaul",
  diremaulseveralwings: "diremaul",
  scarletmonasterygraveyard: "scarletmonastery",
  scarletmonasterylibrary: "scarletmonastery",
  scarletmonasteryarmory: "scarletmonastery",
  scarletmonasterycathedral: "scarletmonastery",
  scarletmonasteryseveralwings: "scarletmonastery",
};

export function instanceArtUrl(instance: string): string {
  const slug = instance
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z0-9]/g, "");
  return `${JOURNAL}/ui-ej-dungeonbutton-${EJ_SLUG[slug] ?? slug}.png`;
}

// "Amnennar the Coldbringer" -> "amnennar-the-coldbringer", "Tuten'kash" -> "tutenkash"
export function bossPortraitUrl(boss: string): string {
  const slug = boss
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${JOURNAL}/ui-ej-boss-${slug}.png`;
}
