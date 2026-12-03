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

// Where the face sits, as a share of the figure's height from the top, and
// how big the square is (2026-12-03, "taurens look weird it shows the top of
// their head and not face", "and same for this orc"). Hunched races carry
// their face well below the top of their hair, horns or topknot.
const FACE: Record<string, { face: number; size: number }> = {
  Tauren: { face: 0.25, size: 0.32 },
  Orc: { face: 0.15, size: 0.3 },
  Troll: { face: 0.12, size: 0.28 },
  Undead: { face: 0.09, size: 0.3 },
};
const DEFAULT_FACE = { face: 0.1, size: 0.28 };

// The square around the face, centred on the figure at face height (a
// weapon held lower down doesn't pull it sideways)
function headBox(alpha: Buffer, width: number, height: number, race?: string) {
  const { face, size } = (race && FACE[race]) || DEFAULT_FACE;
  const solid = (x: number, y: number) => alpha[y * width + x] > 24;
  let top = -1, bottom = -1;
  for (let y = 0; y < height && top < 0; y++) for (let x = 0; x < width; x++) if (solid(x, y)) { top = y; break; }
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (solid(x, y)) { bottom = y; break; }
  if (top < 0) return null;
  const figure = bottom - top + 1;
  const side = Math.round(Math.min(width, height, Math.max(80, figure * size)));
  const faceY = top + figure * face;

  let sum = 0, n = 0;
  const band = Math.max(2, Math.round(figure * 0.03));
  for (let y = Math.max(0, Math.round(faceY) - band); y < Math.min(height, Math.round(faceY) + band); y++) {
    for (let x = 0; x < width; x++) if (solid(x, y)) { sum += x; n++; }
  }
  const cx = n ? sum / n : width / 2;

  const left = Math.round(Math.min(Math.max(0, cx - side / 2), width - side));
  const y0 = Math.round(Math.min(Math.max(0, faceY - side * 0.45), height - side));
  return { left, top: y0, width: side, height: side };
}
