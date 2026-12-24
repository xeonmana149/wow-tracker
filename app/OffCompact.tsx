"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// The menu, top bar and activity panel: everywhere but the compact view
export default function OffCompact({ children }: { children: ReactNode }) {
  return usePathname() === "/compact" ? null : children;
}
