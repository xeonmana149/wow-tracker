"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { farmSecs } from "../../lib/farming";
import type { OpenTrip } from "../../lib/marketUser";
import { Money } from "../auction/ui";
import { loadUnsaved } from "./api";

export const time = (s: number) => {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

export function UnsavedLine({ o }: { o: OpenTrip }) {
  return (
    <>
      {o.who} has a farming session that isn&apos;t saved: {time(farmSecs(o))}{o.zone ? ` in ${o.zone}` : ""}, about <Money c={o.v} />.
    </>
  );
}

// On the dashboard, while there's one to save
export default function UnsavedNotice() {
  const [open, setOpen] = useState<OpenTrip[]>([]);
  useEffect(() => {
    let alive = true;
    loadUnsaved().then((a) => {
      if (alive && a.ok) setOpen(a.data.open);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!open.length) return null;
  return (
    <p role="status" className="mt-3 rounded border border-amber-700/60 bg-amber-950/20 p-3 text-sm">
      <UnsavedLine o={open[0]} /> Press Save trip in game to keep it. <Link href="/farming" className="text-amber-300 hover:underline">Farming</Link>
    </p>
  );
}
