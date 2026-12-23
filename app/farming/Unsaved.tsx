"use client";

import { farmSecs } from "../../lib/farming";
import type { OpenTrip } from "../../lib/marketUser";
import { Money } from "../auction/ui";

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
