import { cookies } from "next/headers";
import type { EncPerson } from "../../lib/encyclopediaWho";
import { WHO_COOKIE } from "../../lib/whoCookie";

const field = "max-w-full rounded bg-neutral-900 px-2 py-1 text-sm ring-1 ring-neutral-700";

// Picks a character, and what to show for them. Goes inside a page's filter
// form. The one picked on the dashboard is listed first.
export async function WhoFields({ people: all, who, show, filters, any = "Everyone" }: { people: EncPerson[]; who: EncPerson | null; show: string; filters: readonly (readonly [string, string])[]; any?: string }) {
  const mine = (await cookies()).get(WHO_COOKIE)?.value;
  const people = [...all].sort((a, b) => Number(b.id === mine) - Number(a.id === mine));
  return (
    <>
      <select name="who" aria-label="Character" defaultValue={who?.id ?? ""} className={field}>
        <option value="">{any}</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.level})
          </option>
        ))}
      </select>
      {filters.length > 0 && (
        <select name="show" aria-label="Show for that character" defaultValue={show} className={field}>
          <option value="">Show all</option>
          {filters.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

export const query = (o: Record<string, string | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const names = (l: string[], max = 3) => l.slice(0, max).join(", ") + (l.length > max ? ` and ${l.length - max} more` : "");
