import Link from "next/link";
import { classIcon } from "../../lib/icons";
import type { LogPerson } from "../../lib/collectionLog";
import GameIcon from "../GameIcon";

// Everyone together, or one character
export default function WhoPicker({ people, who, href }: { people: LogPerson[]; who: LogPerson | null; href: (id: string | null) => string }) {
  return (
    <nav aria-label="Whose collection" className="mt-4 flex gap-2 overflow-x-auto pb-1">
      <Link href={href(null)} aria-current={!who ? "true" : undefined} className={`tab-btn shrink-0 ${!who ? "tab-btn-active" : ""}`}>
        Everyone
      </Link>
      {people.map((p) => (
        <Link key={p.id} href={href(p.id)} aria-current={who?.id === p.id ? "true" : undefined} className={`tab-btn inline-flex shrink-0 items-center gap-1.5 ${who?.id === p.id ? "tab-btn-active" : ""}`}>
          <GameIcon name={classIcon(p.cls)} label={p.cls} size={18} />
          {p.name}
        </Link>
      ))}
    </nav>
  );
}
