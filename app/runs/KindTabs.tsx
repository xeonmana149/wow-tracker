import Link from "next/link";
import { instanceArtUrl } from "../../lib/instanceArt";

// Raids / Dungeons switch on both Performance pages (2026-12-04, "can we
// make these more obvious and stand out more?"): two wide art banners,
// the chosen one lit gold and the other dimmed.
const ART = { raids: instanceArtUrl("Onyxia"), dungeons: instanceArtUrl("Blackrock Depths") };

export type Kind = "raids" | "dungeons";

export default function KindTabs({
  tab,
  href,
  counts,
}: {
  tab: Kind;
  href: (t: Kind) => string;
  counts?: Partial<Record<Kind, number>>;
}) {
  return (
    <nav className="mt-4 grid grid-cols-2 gap-3" aria-label="Raids or dungeons">
      {(["raids", "dungeons"] as Kind[]).map((t) => (
        <Link
          key={t}
          href={href(t)}
          aria-current={t === tab ? "page" : undefined}
          className={`kind-tab ${t === tab ? "on" : ""}`}
          style={{ backgroundImage: `url("${ART[t]}"), linear-gradient(135deg, #3a2a17, #15110b)` }}
        >
          <span className="kind-tab-name">{t === "raids" ? "Raids" : "Dungeons"}</span>
          <span className="kind-tab-sub">
            {counts?.[t] != null ? `${counts[t]} ${counts[t] === 1 ? "run" : "runs"}` : t === "raids" ? "Rankings & runs" : "Runs & records"}
          </span>
        </Link>
      ))}
    </nav>
  );
}
