// The square around a character's face in their armory render (a 1600x1200
// transparent PNG), for their portrait (app/api/avatar/[id]).
//
// 2026-12-04, "can we center this better ... each character portrait is
// different because it changes based on like their weapon size": the old
// crop measured the whole picture's top and bottom, so a weapon held up or
// big shoulder armour stretched it and the face landed somewhere else each
// time. Now the character is measured along their own centre line, from
// the top of the head down to the feet, which weapons and armour don't
// change, and the face sits at a set point of that height for each race.

export type Crop = { left: number; top: number; width: number; height: number };

// Where the face's middle is, down from the top of the head, and how big
// the square is, both as shares of head-to-feet height. Taurens and trolls
// carry their face well below the tips of their horns, hair or mohawk.
// `dx` nudges the square sideways, as a share of height: orcs stand
// hunched and turned, their face ahead of the top of their head and hair
// (2026-12-04, "orcs still too far on the left side").
const RACE: Record<string, { face: number; size: number; dx?: number }> = {
  Tauren: { face: 0.24, size: 0.3 },
  Troll: { face: 0.15, size: 0.3 },
  Orc: { face: 0.11, size: 0.27, dx: -0.04 },
  Undead: { face: 0.115, size: 0.26 },
};
const DEFAULT: { face: number; size: number; dx?: number } = { face: 0.1, size: 0.26 };

export function headBox(alpha: Buffer, width: number, height: number, race?: string | null): Crop | null {
  const solid = (x: number, y: number) => x >= 0 && x < width && alpha[y * width + x] > 24;
  let top = -1,
    bottom = -1;
  for (let y = 0; y < height && top < 0; y++) for (let x = 0; x < width; x++) if (solid(x, y)) { top = y; break; }
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (solid(x, y)) { bottom = y; break; }
  if (top < 0) return null;
  const figure = bottom - top + 1;

  // The body's centre line: the middle of the legs and lower torso, which
  // weapons and shoulders barely move
  const mids: number[] = [];
  for (let y = Math.round(top + figure * 0.5); y < top + figure * 0.85; y += 2) {
    let first = -1,
      last = -1;
    for (let x = 0; x < width; x++) if (solid(x, y)) { if (first < 0) first = x; last = x; }
    if (first >= 0) mids.push((first + last) / 2);
  }
  mids.sort((a, b) => a - b);
  const axis = Math.round(mids.length ? mids[Math.floor(mids.length / 2)] : width / 2);

  const near = (y: number, reach: number) => {
    for (let d = 0; d <= reach; d++) if (solid(axis + d, y) || solid(axis - d, y)) return true;
    return false;
  };

  // Top of the head and the feet, both near the centre line
  const headReach = Math.max(6, Math.round(figure * 0.05));
  let headTop = -1;
  for (let y = top; y < top + figure * 0.45 && headTop < 0; y++) if (near(y, headReach)) headTop = y;
  if (headTop < 0) return null;
  const footReach = Math.max(10, Math.round(figure * 0.14));
  let feet = -1;
  for (let y = bottom; y > headTop && feet < 0; y--) if (near(y, footReach)) feet = y;
  const stature = Math.max(figure * 0.5, feet - headTop);

  const { face, size, dx = 0 } = (race && RACE[race]) || DEFAULT;
  const side = Math.round(Math.min(width, height, Math.max(80, stature * size)));

  // The head's own middle (undead stand turned, their head off the body's
  // centre line, 2026-12-04): start at the top of the head and follow its
  // solid run down row by row, stopping where it runs on into the shoulders
  let x = -1;
  for (let d = 0; d <= headReach && x < 0; d++) x = solid(axis + d, headTop) ? axis + d : solid(axis - d, headTop) ? axis - d : -1;
  const rows: { y: number; x: number; w: number }[] = [];
  const step = Math.max(1, Math.round(stature * 0.004));
  for (let y = headTop; x >= 0 && y <= headTop + stature * (face + 0.2); y += step) {
    let x0 = -1;
    for (let d = 0; d <= step * 3 + 2 && x0 < 0; d++) x0 = solid(x + d, y) ? x + d : solid(x - d, y) ? x - d : -1;
    if (x0 < 0) continue;
    let l = x0,
      r = x0;
    while (l > 0 && solid(l - 1, y)) l--;
    while (r < width - 1 && solid(r + 1, y)) r++;
    if (r - l > stature * 0.14) break;
    x = Math.round((l + r) / 2);
    rows.push({ y, x, w: r - l + 1 });
  }

  // A topknot tied off above the head (2026-12-04, "this one is too low"):
  // where the run pinches in to well under its width so far and then grows
  // again, the head starts at the pinch
  let crown = headTop;
  let widest = 0;
  for (const row of rows) {
    if (row.y > headTop + stature * 0.18) break;
    if (widest > stature * 0.05 && row.w < widest * 0.6) {
      crown = row.y;
      widest = 0;
      continue;
    }
    widest = Math.max(widest, row.w);
  }
  const cy = crown + stature * face;

  // Across: the middle of that run, from the crown down to face height
  let cx = axis;
  const runs = rows.filter((r) => r.y >= crown + stature * 0.03 && r.y <= cy + stature * 0.02).map((r) => r.x);
  if (runs.length) cx = runs.sort((p, q) => p - q)[Math.floor(runs.length / 2)];
  cx += stature * dx;

  const left = Math.round(Math.min(Math.max(0, cx - side / 2), width - side));
  const y0 = Math.round(Math.min(Math.max(0, cy - side / 2), height - side));
  return { left, top: y0, width: side, height: side };
}
