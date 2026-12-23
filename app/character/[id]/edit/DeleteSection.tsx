"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../../lib/supabase";
import DeleteButton from "../DeleteButton";

// Deleting lives here, away from the buttons used every day (2026-12-24)
export default function DeleteSection({ id, name, ownerId }: { id: string; name: string; ownerId: string | null }) {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setIsOwner(!!ownerId && data.user?.id === ownerId));
  }, [ownerId]);
  if (!isOwner) return null;
  return (
    <section className="mt-12 max-w-2xl border-t border-neutral-700 pt-4">
      <h2 className="font-bold">Delete this character</h2>
      <p className="mb-3 mt-1 text-sm text-gray-400">Removes {name} and everything saved for them on the site. This can&apos;t be undone.</p>
      <DeleteButton id={id} />
    </section>
  );
}
