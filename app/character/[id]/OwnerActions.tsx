"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";

export default function OwnerActions({
  characterId,
  ownerId,
}: {
  characterId: string;
  ownerId: string | null;
}) {
  const [isOwner, setIsOwner] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setIsOwner(!!ownerId && data.user?.id === ownerId);
    });
  }, [ownerId]);

  if (!isOwner) return null;

  return (
    <>
      <Link href={`/account/cosmetics?for=${characterId}`} className="rounded bg-blue-600 px-4 py-2 text-white">
        Title &amp; frame
      </Link>
      <Link href={`/character/${characterId}/edit`} className="rounded bg-blue-600 px-4 py-2 text-white">
        Edit character
      </Link>
    </>
  );
}