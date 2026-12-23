"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { callRequests } from "./api";

// A line on the dashboard when a crafting request is waiting on you
export default function RequestsNotice() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    callRequests().then((a) => {
      if (alive && a.ok) setN(a.data.requests.filter((r) => r.waiting).length);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!n) return null;
  return (
    <Link href="/requests" className="mt-4 block rounded-lg border border-amber-700/60 bg-neutral-900/85 p-3 font-semibold text-amber-200 hover:underline">
      {n === 1 ? "A crafting request is" : `${n} crafting requests are`} waiting on you
    </Link>
  );
}
