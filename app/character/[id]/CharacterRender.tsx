// The character's picture from the Forever armory. It's 1600x1200 with the
// character somewhere in the middle; the SVG's viewBox is the box around
// everything drawn (renderBox in lib/armory.ts, measured from the picture),
// so the character fills as much of the space as fits with nothing cut off -
// a wide pose like a sword held out just sits a bit smaller.
export default function CharacterRender({
  href,
  box,
  name,
  align = "xMidYMid",
  className = "",
}: {
  href: string;
  box?: { x: number; y: number; w: number; h: number } | null;
  name: string;
  align?: "xMidYMid" | "xMidYMax";
  className?: string;
}) {
  return (
    <svg
      viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : "330 380 640 620"}
      preserveAspectRatio={`${align} meet`}
      className={className}
      role="img"
      aria-label={`${name}'s character`}
    >
      <image href={href} x="0" y="0" width="1600" height="1200" />
    </svg>
  );
}
