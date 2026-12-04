import sharp from "sharp";
import { supabase } from "../../../../lib/supabase";
import { getArmoryCharacter, renderUrl } from "../../../../lib/armory";
import { headBox } from "../../../../lib/avatarCrop";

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
