import type { ListKind } from "./bisSlots";

// Which gear list the site is tracking against, Pre-BiS or BiS, remembered in
// this browser. A cookie so pages drawn on the server know it too.
export const LIST_COOKIE = "wft-list";
export const asKind = (v: string | null | undefined): ListKind => (v === "bis" ? "bis" : "prebis");
