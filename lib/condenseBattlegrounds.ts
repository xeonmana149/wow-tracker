// Battleground deaths and kills in the activity feed (2026-11-29, "lets
// condense pvp arena kills maybe in one thing so its not spam"): one
// character's deaths and kills in a battleground or arena, with no more than
// an hour between them, show as one row, e.g. "Diyos Forever got 3 kills and
// died 11 times in Warsong Gulch". Only how the feed shows them changes; the
// rows stay in activity_log as they are, so the spam already posted is
// grouped too.

export const BATTLEGROUNDS = [
  "Warsong Gulch",
  "Arathi Basin",
  "Alterac Valley",
  "Eye of the Storm",
  "Strand of the Ancients",
  "Isle of Conquest",
  "Nagrand Arena",
  "Blade's Edge Arena",
  "Dalaran Arena",
  "The Ring of Valor",
];

const PVP_KINDS = new Set(["pvp_kill", "pvp_death", "pve_death"]);
const GAP_MS = 60 * 60 * 1000;

type Row = { id: string; kind: string; message: string; created_at: string; character_id: string | null };

function battleground(message: string): string | null {
  for (const bg of BATTLEGROUNDS) {
    const at = message.indexOf(` in ${bg}`);
    if (at >= 0) {
      const after = message.charAt(at + 4 + bg.length);
      if (after === "" || after === " ") return bg;
    }
  }
  return null;
}

// The character's name: the text before "(lvl N)" or the verb
function characterName(message: string): string {
  const m = /^(.*?)(?: \(lvl \d+\))? (?:killed|was killed|died|fell|drowned|burned)\b/.exec(message);
  return m ? m[1] : message;
}

const times = (n: number, one: string, many: string) => (n === 1 ? one : `${many.replace("#", String(n))}`);

export function battlegroupLabel(name: string, bg: string, kills: number, deaths: number): string {
  const k = kills > 0 ? `got ${times(kills, "1 kill", "# kills")}` : "";
  const d = deaths > 0 ? `died ${times(deaths, "once", "# times")}` : "";
  return `${name} ${[k, d].filter(Boolean).join(" and ")} in ${bg}`;
}

// rows newest first; returns them newest first, each group where its newest
// row was, with that row's id and time
export function condenseBattlegrounds<T extends Row>(rows: T[]): T[] {
  type Group = { at: number; first: T; name: string; bg: string; kills: number; deaths: number; oldest: number };
  const out: (T | Group)[] = [];
  const open = new Map<string, Group>();
  for (const r of rows) {
    const bg = r.character_id && PVP_KINDS.has(r.kind) ? battleground(r.message) : null;
    if (!bg) {
      out.push(r);
      continue;
    }
    const key = `${r.character_id}|${bg}`;
    const t = Date.parse(r.created_at);
    const g = open.get(key);
    if (g && g.oldest - t <= GAP_MS) {
      if (r.kind === "pvp_kill") g.kills++;
      else g.deaths++;
      g.oldest = t;
      continue;
    }
    const ng: Group = {
      at: out.length,
      first: r,
      name: characterName(r.message),
      bg,
      kills: r.kind === "pvp_kill" ? 1 : 0,
      deaths: r.kind === "pvp_kill" ? 0 : 1,
      oldest: t,
    };
    open.set(key, ng);
    out.push(ng);
  }
  return out.map((x) => {
    if (!("first" in x)) return x;
    if (x.kills + x.deaths === 1) return x.first;
    return { ...x.first, message: battlegroupLabel(x.name, x.bg, x.kills, x.deaths) };
  });
}
