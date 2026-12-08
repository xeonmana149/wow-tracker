import { wowIconUrl } from "./icons";

// Icons for the spells on a run page (2026-12-08, "make it so the abilities
// have their correct icon next to it"). The combat log gives spell ids but
// not icons, so each id's icon name comes from Wowhead's tooltip data
// (the same JSON its hover tooltips use), cached by Next for a month.
// Spells Wowhead doesn't know (or a fetch that fails) just get no icon.

const MONTH = 60 * 60 * 24 * 30;

// Swings and shots that the combat log names but gives no useful id
export const FIXED_SPELL_ICONS: Record<string, string> = {
  melee: "inv_sword_04",
  "auto shot": "ability_whirlwind",
  shoot: "ability_shootwand",
  throw: "ability_throw",
  falling: "ability_rogue_quickrecovery",
  lava: "spell_fire_volcano",
  drowning: "spell_shadow_demonbreath",
  fatigue: "spell_nature_sleep",
  fire: "spell_fire_fire",
};

// Forever's own data first (2026-12-08: Forever's new and renumbered
// spells, like Wrack or its Rain of Fire, aren't in Classic's), then Classic's
async function iconFor(id: number, kind: "spell" | "item" = "spell"): Promise<string | null> {
  for (const game of ["forever", "classic"]) {
    try {
      const res = await fetch(`https://nether.wowhead.com/${game}/tooltip/${kind}/${id}`, { next: { revalidate: MONTH } });
      if (!res.ok) continue;
      const j = (await res.json()) as { icon?: unknown };
      if (typeof j.icon === "string" && /^[a-z0-9_]+$/i.test(j.icon)) return j.icon.toLowerCase();
    } catch {
      /* try the next */
    }
  }
  return null;
}

// id -> icon URL for every id Wowhead knows, a few requests at a time
export async function spellIconUrls(ids: Iterable<number>, max = 200, kind: "spell" | "item" = "spell"): Promise<Map<number, string>> {
  const list = [...new Set([...ids].filter((n) => Number.isInteger(n) && n > 0))].slice(0, max);
  const out = new Map<number, string>();
  for (let i = 0; i < list.length; i += 16) {
    const batch = list.slice(i, i + 16);
    const icons = await Promise.all(batch.map((id) => iconFor(id, kind)));
    batch.forEach((id, k) => {
      if (icons[k]) out.set(id, wowIconUrl(icons[k]!));
    });
  }
  return out;
}

export function fixedSpellIcon(name: string): string | null {
  // "Melee (Blackhand Veteran)": damage taken names the mob that swung
  const icon = FIXED_SPELL_ICONS[name.toLowerCase()] ?? FIXED_SPELL_ICONS[name.replace(/\s*\(.*\)$/, "").toLowerCase()];
  return icon ? wowIconUrl(icon) : null;
}

// The same for items (the loot on a run page), from Forever's item data
export const itemIconUrls = (ids: Iterable<number>, max = 200) => spellIconUrls(ids, max, "item");
