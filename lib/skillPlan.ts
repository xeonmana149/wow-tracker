// The cheapest way to raise a crafting profession (2026-12-24, from the site
// review). Pure: prices come in through `cost`, so the rules can be tested.

export type Range = [needs: number, yellow: number, green: number, grey: number, from: number, plan: number];
export type Known = "known" | "trainer" | "plan";
export type Option = { id: number; name: string; range: Range; how: Known; perCraft: number }; // perCraft: materials less what a vendor pays back
export type Step<T extends Option = Option> = { option: T; from: number; to: number; crafts: number };

// Orange always gives a point. The game doesn't publish the other chances;
// these are the usual estimates.
export const CHANCE = { orange: 1, yellow: 0.75, green: 0.25 };

export function colour(r: Range, skill: number): keyof typeof CHANCE | null {
  if (skill < r[0] || skill >= r[3]) return null;
  return skill < r[1] ? "orange" : skill < r[2] ? "yellow" : "green";
}

// The cheapest recipe for each point, joined into steps. `stuck` is the skill
// where nothing usable gives a point any more.
export function plan<T extends Option>(options: T[], from: number, to: number): { steps: Step<T>[]; stuck: number | null } {
  const steps: Step<T>[] = [];
  for (let skill = from; skill < to; skill++) {
    let best: T | null = null;
    let bestCost = Infinity;
    let bestCrafts = 0;
    for (const o of options) {
      const c = colour(o.range, skill);
      if (!c) continue;
      const crafts = 1 / CHANCE[c];
      // A tie goes to the recipe already being made, then to fewer crafts
      const cost = Math.max(0, o.perCraft) * crafts;
      const last = steps[steps.length - 1]?.option;
      if (cost < bestCost - 0.5 || (Math.abs(cost - bestCost) <= 0.5 && (o === last || (best !== last && crafts < bestCrafts)))) {
        best = o;
        bestCost = cost;
        bestCrafts = crafts;
      }
    }
    if (!best) return { steps: done(steps), stuck: skill };
    const last = steps[steps.length - 1];
    if (last && last.option === best) {
      last.to = skill + 1;
      last.crafts += bestCrafts;
    } else steps.push({ option: best, from: skill, to: skill + 1, crafts: bestCrafts });
  }
  return { steps: done(steps), stuck: null };
}

const done = <T extends Option>(steps: Step<T>[]) => steps.map((s) => ({ ...s, crafts: Math.ceil(s.crafts - 1e-9) }));
