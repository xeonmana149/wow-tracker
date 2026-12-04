// Tank, healer or damage for each player in a run (2026-12-04, "make it
// clear the roles everyone was in a dungeon raid"). The combat log never
// says anyone's role, so it's read from what they did: healers healed far
// more than they hit, tanks are tank-capable classes that used tanking
// spells and took a real share of the damage. Checked against 14 recent
// runs, old uploads without spell lists included.
import { identify } from "./runClass";
import type { RunPlayer } from "./runs";
import type { AddonSession } from "./runAddon";

export type Role = "tank" | "healer" | "dps";

const HEAL_CLASSES = new Set(["Priest", "Druid", "Shaman", "Paladin"]);
const TANK_CLASSES = new Set(["Warrior", "Paladin", "Druid"]);
// Defensive Stance and Challenging Shout are left out: damage warriors use them too
const TANK_SPELLS = new Set([
  "Taunt", "Revenge", "Shield Block", "Shield Slam", "Shield Wall",
  "Righteous Fury", "Holy Shield",
  "Growl", "Maul", "Bear Form", "Dire Bear Form", "Challenging Roar",
]);

function spellNames(p: RunPlayer): Set<string> {
  return new Set([...(p.spells ?? []), ...p.damageSpells.map((s) => s.name), ...p.healingSpells.map((s) => s.name)]);
}

// Roles by lower-cased name. `classOf` gives the tracked class when the site
// knows it better than the spells do.
export function runRoles(group: RunPlayer[], classOf?: (name: string) => string | null | undefined): Map<string, Role> {
  const sum = (k: "damage" | "healing" | "taken") => group.reduce((n, p) => n + (p[k] || 0), 0) || 1;
  const healing = sum("healing");
  const taken = sum("taken");
  const out = new Map<string, Role>();
  const tankable: { key: string; share: number }[] = [];
  for (const p of group) {
    if (!p.name) continue;
    const key = p.name.toLowerCase();
    const id = identify(p);
    const cls = classOf?.(p.name) ?? id.cls;
    const healShare = (p.healing || 0) / healing;
    const takenShare = (p.taken || 0) / taken;
    if (cls && HEAL_CLASSES.has(cls) && (p.healing || 0) > 1.5 * (p.damage || 0) && healShare >= 0.03) {
      out.set(key, "healer");
      continue;
    }
    if (cls && TANK_CLASSES.has(cls)) {
      tankable.push({ key, share: takenShare });
      const names = spellNames(p);
      const tankSpells = [...names].some((n) => TANK_SPELLS.has(n)) || (id.cls === cls && id.spec === "Protection");
      if (tankSpells && takenShare >= 0.2) {
        out.set(key, "tank");
        continue;
      }
    }
    out.set(key, "dps");
  }
  // No tank found: whoever tank-capable took the most, if clearly the most
  if (![...out.values()].includes("tank")) {
    const top = tankable.sort((a, b) => b.share - a.share)[0];
    if (top && top.share >= 0.4) out.set(top.key, "tank");
  }
  return out;
}

// The roles group members picked in game, from the addon's run log
// (1.9.27+): any one group member with the addon covers everyone. The game
// gives first names only (plus name-realm), so a role is matched to a full
// log name by name-realm, else by a first name nobody else in the group has.
// Their level comes along from 1.9.28.
const PICKED: Record<string, Role> = { TANK: "tank", HEALER: "healer", DAMAGER: "dps" };
const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ").trim();

export function pickedRoles(
  group: RunPlayer[],
  addon: Record<string, AddonSession> | undefined
): Map<string, { role: Role; level: number | null }> {
  const out = new Map<string, { role: Role; level: number | null }>();
  const entries = Object.values(addon ?? {}).flatMap((s) => s.roles ?? []);
  if (!entries.length) return out;
  const firstCount = new Map<string, number>();
  for (const p of group) if (p.name) firstCount.set(norm(p.name).split(" ")[0], (firstCount.get(norm(p.name).split(" ")[0]) ?? 0) + 1);
  for (const p of group) {
    if (!p.name) continue;
    const full = norm(p.name);
    const raw = norm(p.rawName ?? "");
    const first = full.split(" ")[0];
    const hits = entries.filter((e) => (raw && norm(e.f) === raw) || norm(e.f) === full || norm(e.f).startsWith(full + " "));
    const all = hits.length ? hits : firstCount.get(first) === 1 ? entries.filter((e) => norm(e.n) === first) : [];
    if (!all.length) continue;
    const level = Math.max(0, ...all.map((e) => e.l ?? 0)) || null;
    out.set(p.name.toLowerCase(), { role: PICKED[all.at(-1)!.r], level });
  }
  return out;
}

// A dungeon group is always one tank, one healer and three damage: the
// group finder makes everyone pick. Runs from before the addon recorded
// picks are filled to that shape: the tank-capable player who took the most
// hits (tanking spells count extra), then the heal-capable player who
// healed the most.
function dungeonShape(
  group: RunPlayer[],
  fixed: Map<string, Role>,
  classOf?: (name: string) => string | null | undefined
): Map<string, Role> {
  const out = new Map(fixed);
  const taken = group.reduce((n, p) => n + (p.taken || 0), 0) || 1;
  const free = group.filter((p) => p.name && !out.has(p.name.toLowerCase()));
  const clsOf = (p: RunPlayer) => classOf?.(p.name) ?? identify(p).cls;
  if (![...out.values()].includes("tank")) {
    const tank = free
      .filter((p) => TANK_CLASSES.has(clsOf(p) ?? ""))
      .map((p) => {
        const id = identify(p);
        const spells = [...spellNames(p)].some((n) => TANK_SPELLS.has(n)) || id.spec === "Protection";
        return { p, score: (p.taken || 0) / taken + (spells ? 0.25 : 0) };
      })
      .sort((a, b) => b.score - a.score)[0]?.p;
    if (tank) out.set(tank.name.toLowerCase(), "tank");
  }
  if (![...out.values()].includes("healer")) {
    const healer = free
      .filter((p) => !out.has(p.name.toLowerCase()) && HEAL_CLASSES.has(clsOf(p) ?? "") && (p.healing || 0) > 0)
      .sort((a, b) => (b.healing || 0) - (a.healing || 0))[0];
    if (healer) out.set(healer.name.toLowerCase(), "healer");
  }
  for (const p of group) if (p.name && !out.has(p.name.toLowerCase())) out.set(p.name.toLowerCase(), "dps");
  return out;
}

// Picked roles where the game recorded them; the rest filled in (dungeons
// to one tank, one healer, three damage; raids from what each player did).
// `levels` holds the levels the addon saw.
export function groupRoles(
  group: RunPlayer[],
  addon: Record<string, AddonSession> | undefined,
  classOf?: (name: string) => string | null | undefined
): { roles: Map<string, Role>; picked: Set<string>; levels: Map<string, number> } {
  const picked = pickedRoles(group, addon);
  const fixed = new Map([...picked].map(([k, v]) => [k, v.role] as const));
  const levels = new Map([...picked].filter(([, v]) => v.level).map(([k, v]) => [k, v.level!] as const));
  const named = group.filter((p) => p.name);
  let roles: Map<string, Role>;
  if (named.length <= 5) {
    roles = dungeonShape(named, fixed, classOf);
  } else {
    roles = runRoles(group, classOf);
    for (const [k, r] of fixed) roles.set(k, r);
  }
  return { roles, picked: new Set(picked.keys()), levels };
}

// One player's role in a run (null when they weren't in its group)
export function roleIn(
  run: { data: { group: RunPlayer[]; addon?: Record<string, AddonSession> } },
  name: string,
  cls?: string | null
): Role | null {
  const me = name.toLowerCase();
  const { roles } = groupRoles(run.data.group ?? [], run.data.addon, (n) => (cls && n.toLowerCase() === me ? cls : null));
  return roles.get(me) ?? null;
}

export const ROLE_LABEL: Record<Role, string> = { tank: "Tank", healer: "Healer", dps: "Damage" };
export const ROLE_ORDER: Record<Role, number> = { tank: 0, healer: 1, dps: 2 };
