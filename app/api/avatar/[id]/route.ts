import sharp from "sharp";
import { supabase } from "../../../../lib/supabase";
import { getArmoryCharacter, renderUrl } from "../../../../lib/armory";

// A character's portrait for anywhere the site shows them (2026-12-03, "use
// the player picture icon wherever else applicable"). The armory's own
// avatar sits on a red faction backdrop that hides the face, so this crops
// the head and shoulders out of the transparent full-body render instead
// and puts them on black. 404 when the armory doesn't have the character;
// GameIcon then falls back to the class icon.
export const dynamic = "force-dynamic";

const SIZE = 160;
const CACHE = "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: c } = await supabase.from("characters").select("name, ruleset").eq("id", id).maybeSingle();
  if (!c?.name) return new Response(null, { status: 404 });

  const armory = await getArmoryCharacter(c.name, c.ruleset);
  const url = renderUrl(armory);
  if (!url) return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=3600" } });

  try {
    const res = await fetch(url, { next: { revalidate: 3 * 60 * 60 }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(String(res.status));
    const png = Buffer.from(await res.arrayBuffer());
    const { data: alpha, info } = await sharp(png).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const crop = headBox(alpha, info.width, info.height, armory?.race?.name);
    if (!crop) throw new Error("empty render");
    const out = await sharp(png)
      .extract(crop)
      .resize(SIZE, SIZE)
      .flatten({ background: "#000000" })
      .webp({ quality: 82 })
      .toBuffer();
    return new Response(new Uint8Array(out), { headers: { "Content-Type": "image/webp", "Cache-Control": CACHE } });
  } catch {
    return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=600" } });
  }
}

// Where the face sits and how big the square is, as shares of the figure's
// height (2026-12-03, "taurens look weird it shows the top of their head
// and not face", "and same for this orc"). `face` is measured down from the
// top of the head, not the top of the picture: big shoulder armour (an
// orc's eye-topped pauldrons, "this icon still wrong") can stand higher
// than the head, so the head is found on the body's centre line, where
// shoulders don't reach. Hunched races carry their face further below the
// top of their hair, horns or topknot.
// `face` is from the top of the picture, `fromHead` from the top of the
// head; the lower of the two wins, so armour above the head can only push
// the square down to the face, never up past it.
const FACE: Record<string, { face: number; fromHead: number; size: number }> = {
  Tauren: { face: 0.25, fromHead: 0.12, size: 0.32 },
  Orc: { face: 0.15, fromHead: 0.08, size: 0.3 },
  Troll: { face: 0.12, fromHead: 0.08, size: 0.28 },
  Undead: { face: 0.09, fromHead: 0.06, size: 0.3 },
};
const DEFAULT_FACE = { face: 0.1, fromHead: 0.06, size: 0.28 };

function headBox(alpha: Buffer, width: number, height: number, race?: string) {
  const { face, fromHead, size } = (race && FACE[race]) || DEFAULT_FACE;
  const solid = (x: number, y: number) => alpha[y * width + x] > 24;
  let top = -1,
    bottom = -1;
  for (let y = 0; y < height && top < 0; y++) for (let x = 0; x < width; x++) if (solid(x, y)) { top = y; break; }
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (solid(x, y)) { bottom = y; break; }
  if (top < 0) return null;
  const figure = bottom - top + 1;

  // The body's centre line: the middle of the solid pixels across the
  // torso and legs (40-85% down), which weapons and shoulders barely move
  const xs: number[] = [];
  for (let y = Math.round(top + figure * 0.4); y < top + figure * 0.85; y += 2) {
    let first = -1,
      last = -1;
    for (let x = 0; x < width; x++) if (solid(x, y)) { if (first < 0) first = x; last = x; }
    if (first >= 0) xs.push((first + last) / 2);
  }
  xs.sort((a, b) => a - b);
  const axis = xs.length ? xs[Math.floor(xs.length / 2)] : width / 2;

  // The top of the head: the first solid row near that line
  const reach = Math.max(4, Math.round(figure * 0.05));
  let head = top;
  find: for (let y = top; y < top + figure * 0.4; y++) {
    for (let x = Math.max(0, Math.round(axis - reach)); x < Math.min(width, axis + reach); x++) if (solid(x, y)) { head = y; break find; }
  }
  const faceY = Math.max(top + figure * face, head + figure * fromHead);

  // Centre on the head at face height: the solid run there that crosses
  // the centre line, not the whole row (shoulders would pull it sideways)
  const y = Math.min(height - 1, Math.round(faceY));
  let l = Math.round(axis),
    r = Math.round(axis);
  if (solid(Math.round(axis), y)) {
    while (l > 0 && solid(l - 1, y)) l--;
    while (r < width - 1 && solid(r + 1, y)) r++;
  }
  const headWidth = r - l;
  let cx = headWidth > 0 && headWidth < figure * 0.3 ? (l + r) / 2 : axis;
  if (head - top < figure * 0.03) {
    // Nothing above the head: centre on everything solid at face height,
    // which keeps hair and horns in the frame
    let sum = 0,
      n = 0;
    const band = Math.max(2, Math.round(figure * 0.03));
    for (let yy = Math.max(0, y - band); yy < Math.min(height, y + band); yy++) {
      for (let x = 0; x < width; x++) if (solid(x, yy)) { sum += x; n++; }
    }
    if (n) cx = sum / n;
  }

  const side = Math.round(Math.min(width, height, Math.max(80, figure * size)));
  const left = Math.round(Math.min(Math.max(0, cx - side / 2), width - side));
  const y0 = Math.round(Math.min(Math.max(0, faceY - side * 0.45), height - side));
  return { left, top: y0, width: side, height: side };
}
