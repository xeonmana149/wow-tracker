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

  const url = renderUrl(await getArmoryCharacter(c.name, c.ruleset));
  if (!url) return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=3600" } });

  try {
    const res = await fetch(url, { next: { revalidate: 3 * 60 * 60 }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(String(res.status));
    const png = Buffer.from(await res.arrayBuffer());
    const { data: alpha, info } = await sharp(png).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const crop = headBox(alpha, info.width, info.height);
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

// The square around the head: the top of the figure, centred on where the
// top rows actually are (a raised weapon or a wide shoulder piece shouldn't
// pull it sideways), sized from the figure's height so tall and short races
// both get head and shoulders.
function headBox(alpha: Buffer, width: number, height: number) {
  const solid = (x: number, y: number) => alpha[y * width + x] > 24;
  let top = -1, bottom = -1;
  for (let y = 0; y < height && top < 0; y++) for (let x = 0; x < width; x++) if (solid(x, y)) { top = y; break; }
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (solid(x, y)) { bottom = y; break; }
  if (top < 0) return null;
  const figure = bottom - top + 1;
  const side = Math.round(Math.min(width, height, Math.max(80, figure * 0.3)));

  // Centre of the solid pixels in the top tenth of the figure
  let sum = 0, n = 0;
  const band = Math.max(4, Math.round(figure * 0.1));
  for (let y = top; y < Math.min(height, top + band); y++) {
    for (let x = 0; x < width; x++) if (solid(x, y)) { sum += x; n++; }
  }
  const cx = n ? sum / n : width / 2;

  const left = Math.round(Math.min(Math.max(0, cx - side / 2), width - side));
  const y0 = Math.round(Math.min(Math.max(0, top - side * 0.08), height - side));
  return { left, top: y0, width: side, height: side };
}
