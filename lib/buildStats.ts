// What a talent build adds to a character's sheet, as plain numbers a page can
// use without the talent trees (gear sets, 2026-12-27). Read from the talents'
// own Forever text; anything that only works some of the time is left out.

import { deriveStats } from "./derivedStats";
import { buildBonus } from "./talent-effects";
import { descFor, keyOf, type ClassData, type Ranks } from "./talents";

export type TalentBonus = {
  add: Record<string, number>; // by character_stats key
  pct: Record<string, number>;
  hit: number; // talents and racials
  spellHit: number; // more, for spells only
  defense: number;
  block: number;
  // Shares of Intellect or Spirit turned into something else
  intAp: number;
  intSpell: number;
  intHeal: number;
  intArmor: number;
  spiSpell: number;
  spiHeal: number;
};

export function talentBonus(data: ClassData, ranks: Ranks, race: string | null): TalentBonus {
  const { add, pct } = buildBonus(data, ranks);
  const learned = data.trees.flatMap((tree) => tree.talents.flatMap((t) => {
    const rank = ranks[keyOf(tree, t)] ?? 0;
    return rank > 0 ? [{ slot: 1, tree: tree.name, talent: t.name, rank, text: t.passive ? (descFor(t, rank)?.text ?? "") : "" }] : [];
  }));
  const d = deriveStats({ level: 60, cls: data.class, race, gear: [], talents: learned, talentSlot: 1 });
  const out: TalentBonus = { add, pct, hit: d.hit, spellHit: d.spellHit - d.hit, defense: d.defense - 300, block: 0, intAp: 0, intSpell: 0, intHeal: 0, intArmor: 0, spiSpell: 0, spiHeal: 0 };
  for (const { text } of learned) {
    const of = (re: RegExp) => Number(text.match(re)?.[1] ?? 0) / 100;
    out.block += Number(text.match(/^Increases your chance to block attacks with your shield by (\d+)%/i)?.[1] ?? 0);
    out.intAp += of(/Attack Power by (?:an amount equal to )?(\d+)% of your Intellect/i);
    out.intArmor += of(/Armor by an amount equal to (\d+)% of your Intellect/i);
    const both = of(/spell damage and healing by up to (\d+)% of your Intellect/i);
    out.intSpell += both || of(/spell damage by up to (\d+)% of your Intellect/i);
    out.intHeal += both || of(/spell healing by (?:up to )?(\d+)% of your Intellect/i);
    out.spiHeal += of(/spell healing by up to (\d+)% of your total Spirit/i);
    out.spiSpell += of(/spell damage by up to (\d+)% of your total Spirit/i);
  }
  return out;
}
