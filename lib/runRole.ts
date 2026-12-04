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
const PICKED: Record<string, Role> = { TANK: "tank", HEALER: "healer", DAMAGER: "dps" };
const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ").trim();

export function pickedRoles(group: RunPlayer[], addon: Record<string, AddonSession> | undefined): Map<string, Role> {
  const out = new Map<string, Role>();
  const entries = Object.values(addon ?? {}).flatMap((s) => s.roles ?? []);
  if (!entries.length) return out;
  const firstCount = new Map<string, number>();
  for (const p of group) if (p.name) firstCount.set(norm(p.name).split(" ")[0], (firstCount.get(norm(p.name).split(" ")[0]) ?? 0) + 1);
  for (const p of group) {
    if (!p.name) continue;
    const full = norm(p.name);
    const raw = norm(p.rawName ?? "");
    const first = full.split(" ")[0];
    const hit =
      entries.find((e) => (raw && norm(e.f) === raw) || norm(e.f) === full || norm(e.f).startsWith(full + " ")) ??
      (firstCount.get(first) === 1 ? entries.find((e) => norm(e.n) === first) : undefined);
    if (hit) out.set(p.name.toLowerCase(), PICKED[hit.r]);
  }
  return out;
}

// Picked roles where the game recorded them, the log's guess for the rest
export function groupRoles(
  group: RunPlayer[],
  addon: Record<string, AddonSession> | undefined,
  classOf?: (name: string) => string | null | undefined
): { roles: Map<string, Role>; picked: Set<string> } {
  const roles = runRoles(group, classOf);
  const picked = pickedRoles(group, addon);
  for (const [k, r] of picked) roles.set(k, r);
  return { roles, picked: new Set(picked.keys()) };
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
