import { cookies } from "next/headers";
import Link from "next/link";
import { classIcon } from "../../lib/icons";
import type { LogPerson } from "../../lib/collectionLog";
import { WHO_COOKIE } from "../../lib/whoCookie";
import GameIcon from "../GameIcon";

// Everyone together, or one character. The one picked on the dashboard is
// listed first.
export default async function WhoPicker({ people: all, who, href }: { people: LogPerson[]; who: LogPerson | null; href: (id: string | null) => string }) {
  const mine = (await cookies()).get(WHO_COOKIE)?.value;
  const people = [...all].sort((a, b) => Number(b.id === mine) - Number(a.id === mine));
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
