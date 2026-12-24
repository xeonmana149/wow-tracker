// Who may move a crafting request along, and to where. Shared by the
// server, which decides, and the page, which shows the matching buttons.

export type Status = "open" | "accepted" | "ready" | "delivered" | "declined" | "cancelled";
export type Action = "accept" | "decline" | "ready" | "deliver" | "cancel";
export type Side = "requester" | "crafter";

export const LIVE: Status[] = ["open", "accepted", "ready"];

const RULES: Record<Action, { by: Side[]; from: Status[]; to: Status }> = {
  accept: { by: ["crafter"], from: ["open"], to: "accepted" },
  // Also backing out of one already taken on
  decline: { by: ["crafter"], from: LIVE, to: "declined" },
  ready: { by: ["requester", "crafter"], from: ["accepted"], to: "ready" },
  // Only the person who asked can say it arrived
  deliver: { by: ["requester"], from: ["accepted", "ready"], to: "delivered" },
  cancel: { by: ["requester"], from: LIVE, to: "cancelled" },
};

export const isAction = (a: unknown): a is Action => typeof a === "string" && Object.hasOwn(RULES, a);

// Where an action leads, or null when it isn't allowed. `named` is whether
// the request is for one crafter: one open to anybody can't be declined.
export function next(action: Action, side: Side, status: Status, named: boolean): Status | null {
  const r = RULES[action];
  if (!r.by.includes(side) || !r.from.includes(status)) return null;
  if (action === "decline" && !named) return null;
  return r.to;
}

export const actionsFor = (side: Side, status: Status, named: boolean): Action[] =>
  (Object.keys(RULES) as Action[]).filter((a) => next(a, side, status, named) !== null);

// Who may delete one for good. A declined one stays until the person who
// asked has seen it, and a delivered one counts in the Competitions.
export const canRemove = (side: Side, status: Status): boolean => status === "cancelled" || (status === "declined" && side === "requester");

// Whether it's this side's turn to do something
export const isWaitingOn = (side: Side, status: Status): boolean =>
  side === "crafter" ? status === "open" || status === "ready" : status === "accepted";

// What a new request may hold. Returns what's wrong, or the cleaned values.
export const MAX_TIMES = 100;
export const MAX_NOTE = 300;
export const MAX_TIP = 100_000_000; // 10,000 gold
export function cleanDraft(b: Record<string, unknown>, reagents: number[]): { error: string } | { times: number; brings: number[]; tip: number; note: string | null } {
  const times = b.times;
  if (typeof times !== "number" || !Number.isInteger(times) || times < 1 || times > MAX_TIMES) return { error: `Choose between 1 and ${MAX_TIMES} crafts.` };
  const tip = b.tip ?? 0;
  if (typeof tip !== "number" || !Number.isInteger(tip) || tip < 0 || tip > MAX_TIP) return { error: "That tip isn't a valid amount." };
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > MAX_NOTE) return { error: `Keep the note under ${MAX_NOTE} characters.` };
  const wanted = new Set(Array.isArray(b.brings) ? b.brings : []);
  return { times, brings: reagents.filter((id) => wanted.has(id)), tip, note: note || null };
}
