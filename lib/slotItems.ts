// Server-only. Every item that goes in a slot, with what it gives, for
// choosing gear (2026-12-27, gear sets). Read from the items table once a day
// a slot and kept small in Vercel's data cache, so searching costs the
// database nothing. For many items the table has Classic's numbers: they sort
// the list, and the real ones show once an item is picked.

import "server-only";
import { SLOT_INVENTORY } from "./bisSlots";
import { gearTotals, type TotalsItem } from "./gearTotals";
import { stableCache } from "./stableCache";
import { supabaseAdmin } from "./supabaseAdmin";

export type SlotItem = { id: number; name: string; color: string | null; icon: number | null; iconName: string | null; level: number; req: number; type: string | null; classes: string | null; gives: Record<string, number> };
type Db = TotalsItem & { id: number; quality_color: string | null; icon: number | null; icon_name: string | null; level: number | null; required_level: number | null; item_subclass: string | null; classes_text: string | null };

const load = stableCache(
  "slot-items-1",
  async (types: string): Promise<SlotItem[]> => {
    const out: SlotItem[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from("items")
        .select("id, name, quality_color, icon, icon_name, level, required_level, item_subclass, classes_text, armor, stats, spell_lines")
        .in("inventory_type", types.split(","))
        .eq("hidden", false)
        .order("id")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const r of data as unknown as Db[]) {
        if (!r.name || /^(QA|TEST|Monster - |Deprecated|\[PH\]|OLD)/i.test(r.name)) continue;
        const t = gearTotals([{ name: "", armor: r.armor, stats: r.stats, spell_lines: r.spell_lines }]);
        out.push({
          id: r.id, name: r.name, color: r.quality_color ? `#${r.quality_color.replace("#", "")}` : null, icon: r.icon, iconName: r.icon ? null : r.icon_name,
          level: r.level ?? 0, req: r.required_level ?? 0, type: r.item_subclass, classes: r.classes_text,
          gives: Object.fromEntries([...t.stats, ...t.bonuses].map((x) => [x.key, x.value])),
        });
      }
      if (data.length < 1000) return out;
    }
  },
  24 * 3600
);

export const slotItems = (slot: string): Promise<SlotItem[]> => load((SLOT_INVENTORY[slot] ?? []).join(","));
