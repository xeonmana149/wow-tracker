import { wholePlace } from "./instanceWings";
import { placeName, type RunRow } from "./runs";
import { isReset } from "./runBosses";
import { bossName, isBossPull } from "./foreverDungeons";

// One character's damage across every run they were in (2026-12-03, "keep
// track of total damage done per character too per boss fight and overall
// for each dungeon/raid run"), from everyone's uploads - they can be in a
// run someone else logged.

export type RunDamage = {
  run: RunRow;
  damage: number;
  dps: number;
  healing: number;
  share: number; // of the group's damage, 0..1
  rank: number; // 1 = top damage in the group
  groupSize: number;
};

export type BossDamage = {
  instance: string;
  boss: string;
  pulls: number;
  kills: number;
  damage: number; // over every pull, kills and wipes
  best: { damage: number; dps: number; runId: string; characterId: string } | null; // best single kill
};

export type CharacterDamage = {
  runs: RunDamage[];
  bosses: BossDamage[];
  total: { damage: number; healing: number; runs: number; bossDamage: number };
};

export function characterDamage(runs: RunRow[], name: string): CharacterDamage {
  const me = name.toLowerCase();
  const out: RunDamage[] = [];
  const bosses = new Map<string, BossDamage>();
  for (const r of runs) {
    const group = r.data.group ?? [];
    const p = group.find((g) => g.name?.toLowerCase() === me);
    if (!p) continue;
    const groupDamage = group.reduce((n, g) => n + (g.damage || 0), 0);
    out.push({
      run: r,
      damage: p.damage || 0,
      dps: p.dps || 0,
      healing: p.healing || 0,
      share: groupDamage > 0 ? (p.damage || 0) / groupDamage : 0,
      rank: 1 + group.filter((g) => (g.damage || 0) > (p.damage || 0)).length,
      groupSize: group.length,
    });
    for (const b of r.data.bosses ?? []) {
      if (isReset(b) || !isBossPull(r.instance, b.name)) continue;
      const mine = b.players.find((x) => x.name?.toLowerCase() === me);
      if (!mine) continue;
      const nameShown = bossName(b.name);
      const place = wholePlace(placeName(r.instance));
      const k = `${place}|${nameShown}`.toLowerCase();
      const e = bosses.get(k) ?? { instance: place, boss: nameShown, pulls: 0, kills: 0, damage: 0, best: null };
      e.pulls++;
      e.damage += mine.damage || 0;
      if (b.kill) {
        e.kills++;
        const dps = (mine.damage || 0) / Math.max(1, b.duration);
        if (!e.best || mine.damage > e.best.damage) e.best = { damage: mine.damage, dps, runId: r.id, characterId: r.character_id };
      }
      bosses.set(k, e);
    }
  }
  const list = [...bosses.values()].sort((a, b) => a.instance.localeCompare(b.instance) || b.damage - a.damage);
  return {
    runs: out,
    bosses: list,
    total: {
      damage: out.reduce((n, r) => n + r.damage, 0),
      healing: out.reduce((n, r) => n + r.healing, 0),
      runs: out.length,
      bossDamage: list.reduce((n, b) => n + b.damage, 0),
    },
  };
}
