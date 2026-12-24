// What the enchants card and the raid checklist are given (lib/enchantPlan.ts)
export type EnchantMat = { id: number; name: string; icon: string | null; color: string; n: number };
export type EnchantOption = {
  id: number;
  name: string;
  label: string; // "+9 Strength"
  text: string; // Wowhead's wording
  url: string;
  uses: number; // how many of the top players sampled have it here
  stronger?: boolean; // than the best: few have it
  by: "enchanter" | "item" | "reward";
  from: string | null; // the quest or reputation it's from
  recipe: number | null;
  item: number | null;
  cost: number | null; // null = no price for it, or for part of it
  short: string[]; // materials nobody is selling enough of
  mats: EnchantMat[];
  makers: string[]; // friends who know it
};
export type EnchantStatus = "missing" | "weaker" | "good" | "best";
export type EnchantRow = {
  slot: string;
  item: { id: number | null; name: string };
  replacing: string | null; // the Pre-BiS item meant for this slot
  now: { label: string; uses: number } | null;
  status: EnchantStatus;
  optional: boolean; // most top players leave this slot bare
  sample: number; // top players looked at
  pooled: boolean; // too few of this spec use that kind of item: the role's players instead
  best: EnchantOption;
  others: EnchantOption[];
};
export type EnchantView = { spec: string; specs: string[]; fetched: string; priced: boolean; rows: EnchantRow[]; wanted: EnchantRow[] }; // rows: what they wear; wanted: the items on the list
export const enchantScore = (rows: EnchantRow[]) => {
  const counted = rows.filter((r) => !r.optional);
  return { done: counted.filter((r) => r.status === "best" || r.status === "good").length, of: counted.length };
};
