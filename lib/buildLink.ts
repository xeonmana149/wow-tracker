import { availability, keyOf, treePoints, type ClassData, type Ranks } from "./talents";

// A talent build as a short code for a link (2026-12-24, from the site review).
// Each learned talent is four characters: three from its name and one for the
// rank. Names rather than positions, because the trees update by themselves
// (lib/server-data) and a moved talent mustn't turn into a different one.

function idOf(key: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return (h % 46656).toString(36).padStart(3, "0");
}

export function encodeBuild(data: ClassData, ranks: Ranks): string {
  let out = "";
  for (const tree of data.trees)
    for (const talent of tree.talents) {
      const rank = ranks[keyOf(tree, talent)] ?? 0;
      if (rank > 0) out += idOf(keyOf(tree, talent)) + rank.toString(36);
    }
  return out;
}

export type SharedBuild = {
  ranks: Ranks;
  // Talents in the link that the trees no longer have
  missing: number;
  // Something in it can't be learned with today's trees
  broken: boolean;
};

export function decodeBuild(data: ClassData, code: string): SharedBuild {
  const byId = new Map(
    data.trees.flatMap((tree) => tree.talents.map((t) => [idOf(keyOf(tree, t)), { key: keyOf(tree, t), max: t.max }] as const))
  );
  const ranks: Ranks = {};
  let missing = 0;
  const clean = code.toLowerCase().slice(0, 400);
  for (let i = 0; i < clean.length; i += 4) {
    const found = byId.get(clean.slice(i, i + 3));
    const rank = parseInt(clean[i + 3] ?? "", 36);
    if (!found || !(rank > 0)) missing++;
    else ranks[found.key] = Math.min(found.max, rank);
  }
  const broken = data.trees.some((tree) =>
    tree.talents.some((t) => (ranks[keyOf(tree, t)] ?? 0) > 0 && !availability(tree, t, ranks).ok)
  );
  return { ranks, missing, broken };
}

export function buildPath(data: ClassData, ranks: Ranks) {
  const code = encodeBuild(data, ranks);
  return `/talents?class=${encodeURIComponent(data.class.toLowerCase())}${code ? `&b=${code}` : ""}`;
}

// "10 / 0 / 41", and the tree with the most points
export function buildSummary(data: ClassData, ranks: Ranks) {
  const points = data.trees.map((t) => treePoints(t, ranks));
  const most = Math.max(...points);
  return { split: points.join(" / "), spent: points.reduce((a, b) => a + b, 0), main: most > 0 ? data.trees[points.indexOf(most)].name : null };
}
