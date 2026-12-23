// Server-only. An account's price alerts (lib/priceAlerts.ts), checked
// against the latest auction snapshot. Private: one small file per account
// in the market bucket (price-alerts/<user id>.json).

import "server-only";
import { itemLooks, type ItemLook } from "./goldWallet";
import { getJsonOrThrow, putJson } from "./marketStore";
import { getMarket, type Market } from "./marketView";
import { checkAlert, cleanAlerts, moneyText, NO_ALERTS, type AlertSettings, type AlertState, type PriceAlert } from "./priceAlerts";

export type AlertRow = PriceAlert & { look: ItemLook; state: AlertState | null }; // null: no auction data for it
export type AlertView = { rev: number; alerts: AlertRow[]; snapT: number | null };
export type AlertHit = { id: string; dir: string; price: number; title: string; body: string };

const file = (user: string) => `price-alerts/${user}.json`;
// Blizzard's snapshots are hourly; older than this and they've stopped
const TOO_OLD = 3 * 3600;

async function read(user: string): Promise<AlertSettings> {
  const raw = await getJsonOrThrow(file(user));
  if (raw === null) return NO_ALERTS;
  const s = cleanAlerts(raw);
  // Never treat a file we can't make sense of as empty: saving would wipe it
  if (!s) throw new Error("price alerts file is damaged");
  return s;
}

export async function alertView(user: string): Promise<AlertView> {
  const { rev, alerts } = await read(user);
  if (!alerts.length) return { rev, alerts: [], snapT: null };
  const markets = new Map<number, Market | null>();
  for (const h of new Set(alerts.map((a) => a.house))) {
    const m = await getMarket(h).catch(() => null);
    markets.set(h, m?.house === h ? m : null);
  }
  const any = [...markets.values()].find(Boolean) ?? null;
  const looks = await itemLooks([...new Set(alerts.map((a) => a.item))], any);
  return {
    rev,
    snapT: any?.snapT ?? null,
    alerts: alerts.map((a) => {
      const m = markets.get(a.house);
      return { ...a, look: looks.get(a.item) ?? { id: a.item, name: `Item ${a.item}`, color: "#ffffff", icon: null }, state: m ? checkAlert(a, m.ladder[a.item] ?? []) : null };
    }),
  };
}

// False when the alerts were changed somewhere else since they were read
export async function saveAlerts(user: string, next: AlertSettings): Promise<boolean> {
  const had = await read(user);
  if (had.rev !== next.rev) return false;
  await putJson(file(user), { ...next, rev: had.rev + 1 });
  return true;
}

// For the tracker app's popups: the alerts that are true right now, worded.
// The app remembers which it has already shown. Null without fresh prices.
export async function alertHits(user: string): Promise<AlertHit[] | null> {
  const v = await alertView(user);
  if (!v.alerts.length) return [];
  if (!v.snapT || Date.now() / 1000 - v.snapT > TOO_OLD) return null;
  return v.alerts.flatMap((a) => {
    if (!a.state?.hit || a.state.cheapest === null) return [];
    const now = moneyText(a.state.cheapest);
    return [{
      id: a.id,
      dir: a.dir,
      price: a.state.cheapest,
      title: a.dir === "below" ? `${a.look.name} is down to ${now}` : `${a.look.name} is up to ${now}`,
      body: a.dir === "below"
        ? `${a.state.available.toLocaleString("en-US")} for sale at ${moneyText(a.price)} or less. Check in game before you buy.`
        : `The cheapest one listed is at or above your ${moneyText(a.price)}.`,
    }];
  });
}
