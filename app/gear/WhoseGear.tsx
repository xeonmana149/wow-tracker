"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { rememberWho } from "../../lib/whoCookie";

export type GearPerson = { id: string; name: string; class: string; level: number; user_id: string | null };

// Whose gear to show: your characters first, then everyone else's
export default function WhoseGear({ people, who }: { people: GearPerson[]; who: string | null }) {
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id ?? null;
      setMe(id);
      // Nobody picked yet: your highest level character
      const first = !who && id ? people.find((p) => p.user_id === id) : null;
      if (first) router.replace(`/gear?who=${first.id}`);
    });
  }, [who, people, router]);
  const mine = people.filter((p) => me && p.user_id === me);
  const rest = people.filter((p) => !mine.includes(p));
  const option = (p: GearPerson) => <option key={p.id} value={p.id}>{p.name} ({p.level} {p.class})</option>;
  return (
    <label className="text-sm text-gray-300">Character
      <select
        value={who ?? ""}
        onChange={(e) => {
          if (mine.some((p) => p.id === e.target.value)) rememberWho(e.target.value);
          router.push(`/gear?who=${e.target.value}`);
        }}
        className="mt-1 block max-w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-gray-100"
      >
        <option value="" disabled>Choose one</option>
        {who && !people.some((p) => p.id === who) && <option value={who}>This character</option>}
        {mine.length > 0 ? <><optgroup label="My characters">{mine.map(option)}</optgroup><optgroup label="Everyone else">{rest.map(option)}</optgroup></> : rest.map(option)}
      </select>
    </label>
  );
}
