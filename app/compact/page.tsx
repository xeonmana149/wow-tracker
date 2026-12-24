import type { Metadata } from "next";
import Compact from "./Compact";

export const metadata: Metadata = { title: "Compact · WoW Forever Tracker" };

export default function CompactPage() {
  return <Compact />;
}
