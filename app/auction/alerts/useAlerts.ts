"use client";

import { useEffect, useState } from "react";
import type { PriceAlert } from "../../../lib/priceAlerts";
import type { AlertRow, AlertView } from "../../../lib/priceAlertStore";
import { supabase } from "../../../lib/supabase";

type Answer = { ok: true; data: AlertView } | { ok: false; signedOut: boolean; error: string };

async function call(save?: { rev: number; alerts: PriceAlert[] }): Promise<Answer> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, signedOut: true, error: "Log in first." };
  try {
    const res = await fetch("/api/alerts", {
      method: save ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(save ? { "Content-Type": "application/json" } : {}) },
      ...(save ? { body: JSON.stringify(save) } : {}),
    });
    const json = await res.json();
    return res.ok ? { ok: true, data: json } : { ok: false, signedOut: res.status === 401, error: json.error ?? "That didn't work." };
  } catch {
    return { ok: false, signedOut: false, error: "Couldn't reach the site. Try again in a minute." };
  }
}

export const loadAlerts = () => call();

const bare = ({ id, item, house, dir, price, qty }: AlertRow): PriceAlert => ({ id, item, house, dir, price, qty });

// The visitor's alerts, and ways to change them
export function useAlerts() {
  const [view, setView] = useState<AlertView | null>(null);
  const [problem, setProblem] = useState<{ signedOut: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    call().then((a) => {
      if (!alive) return;
      if (a.ok) setView(a.data);
      else setProblem(a);
    });
    return () => {
      alive = false;
    };
  }, []);
  async function save(alerts: PriceAlert[]): Promise<boolean> {
    if (!view) return false;
    setBusy(true);
    const a = await call({ rev: view.rev, alerts });
    setBusy(false);
    if (a.ok) setView(a.data);
    setProblem(a.ok ? null : a);
    return a.ok;
  }
  return {
    view,
    problem,
    busy,
    add: (a: Omit<PriceAlert, "id">) => save([...(view?.alerts ?? []).map(bare), { ...a, id: crypto.randomUUID() }]),
    remove: (id: string) => save((view?.alerts ?? []).filter((x) => x.id !== id).map(bare)),
  };
}
