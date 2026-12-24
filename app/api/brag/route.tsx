import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import sharp from "sharp";
import { bragFor } from "../../../lib/brag";
import { RUN_CLASS_COLORS } from "../../../lib/runs";

// A brag card as a PNG: ?post=<activity id>, or ?user=&kind=&what= for a
// player's best result of one kind (lib/brag.ts)
export const maxDuration = 60;

async function heading(): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Cinzel:wght@700", { next: { revalidate: 604800 }, signal: AbortSignal.timeout(5000) })).text();
    const url = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)/)?.[1];
    if (!url) return null;
    const res = await fetch(url, { next: { revalidate: 604800 }, signal: AbortSignal.timeout(5000) });
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

// The character's portrait as a PNG (the picture maker can't read WebP)
async function face(origin: string, id: string | null): Promise<string | null> {
  if (!id) return null;
  try {
    const res = await fetch(`${origin}/api/avatar/${id}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return null;
    return `data:image/png;base64,${(await sharp(Buffer.from(await res.arrayBuffer())).png().toBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const q = Object.fromEntries(req.nextUrl.searchParams);
  let b;
  try {
    b = await bragFor(q);
  } catch (e) {
    console.error("brag:", e);
    return new Response("Couldn't make that picture. Try again in a minute.", { status: 503 });
  }
  if (!b) return new Response("There's nothing to show for that.", { status: 404 });
  const [font, img] = await Promise.all([heading(), face(req.nextUrl.origin, b.characterId)]);
  const color = RUN_CLASS_COLORS[b.cls ?? ""] ?? "#f3e3bd";
  const when = b.at ? new Date(b.at).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Adelaide" }) : "";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: 26, background: "linear-gradient(135deg, #2a1c10 0%, #100d0b 60%, #16120d 100%)", fontFamily: font ? "Cinzel" : undefined }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 52, padding: "0 56px", border: "3px solid #a87c34", borderRadius: 18, position: "relative" }}>
          <div style={{ width: 270, height: 270, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 270, border: `6px solid ${color}`, background: "#000", overflow: "hidden", flexShrink: 0 }}>
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img} width={270} height={270} alt="" />
            ) : <div style={{ display: "flex", fontSize: 130, color }}>{b.who.charAt(0)}</div>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", fontSize: 27, color: "#d9a943", letterSpacing: 2 }}>{b.title}</div>
            <div style={{ display: "flex", fontSize: 54, color, marginTop: 8 }}>{b.who}</div>
            <div style={{ display: "flex", fontSize: b.big.length > 110 ? 30 : b.big.length > 50 ? 38 : 50, lineHeight: 1.25, color: "#fff7e3", marginTop: 20 }}>{b.big.length > 190 ? `${b.big.slice(0, 187)}...` : b.big}</div>
            {b.small && <div style={{ display: "flex", fontSize: 34, color: "#d8cbb5", marginTop: 12 }}>{b.small}</div>}
          </div>
          <div style={{ position: "absolute", left: 56, right: 56, bottom: 24, display: "flex", justifyContent: "space-between", fontSize: 21, color: "#a1937c" }}>
            <span>{when}</span>
            <span>WoW Forever Tracker</span>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: font ? [{ name: "Cinzel", data: font, weight: 700, style: "normal" }] : undefined, headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } }
  );
}
