"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  KIND_LABEL,
  currentItems,
  deleteLoadout,
  listLoadouts,
  loadIntoPrebis,
  saveLoadout,
  setActive,
  updateLoadout,
  type Loadout,
  type LoadoutKind,
} from "../../../lib/loadouts";

// Saved loadouts on the Pre-BiS card (2026-12-10, "make the pre-bis like
// loadouts I can make ... save as pre-bis or bis, allow a name to be
// set"): pick one to load into the list, save the list as a new one,
// update, rename or delete. Visitors see which loadout is in use.
// Data: lib/loadouts.ts.
export default function LoadoutBar({
  characterId,
  isOwner,
  onLoaded,
  refreshKey = 0,
}: {
  characterId: string;
  isOwner: boolean;
  onLoaded: () => void | Promise<void>;
  refreshKey?: number;
}) {
  const router = useRouter();
  const [list, setList] = useState<Loadout[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const [mode, setMode] = useState<"idle" | "new" | "rename">("idle");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<LoadoutKind>("prebis");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    const r = await listLoadouts(characterId);
    setList(r.list);
    setError(r.error ?? null);
    setPick((p) => (r.list.some((l) => l.id === p) ? p : (r.list.find((l) => l.active) ?? r.list[r.list.length - 1])?.id ?? ""));
  }, [characterId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload, refreshKey]);

  const chosen = list.find((l) => l.id === pick) ?? null;
  const active = list.find((l) => l.active) ?? null;
  const inUse: LoadoutKind = active?.kind ?? "prebis"; // what the list below counts as

  if (!isOwner) {
    return active ? (
      <p className="mt-2 text-xs text-gray-400">
        Using the <b className="text-gray-200">{active.name}</b> {KIND_LABEL[active.kind]} loadout
        {list.length > 1 ? ` (${list.length} saved)` : ""}.
      </p>
    ) : null;
  }
  if (error) return <p className="mt-2 text-xs text-amber-300">{error}</p>;

  async function run(fn: () => Promise<string | null | void>) {
    setBusy(true);
    setMessage("");
    try {
      const err = await fn();
      if (err) setMessage(err);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    await reload();
    // The page around the card says which list is which
    router.refresh();
    setBusy(false);
  }

  const load = () =>
    run(async () => {
      if (!chosen) return;
      if (!window.confirm(chosen.active ? `Put the list below back to how "${chosen.name}" was saved?` : `Load "${chosen.name}"? The list below is kept under Loadouts.`)) return;
      const r = await loadIntoPrebis(characterId, chosen);
      if (r.error) return r.error;
      await onLoaded();
      setMessage(`Loaded ${r.put} item${r.put === 1 ? "" : "s"}${r.skipped ? `; ${r.skipped} not on the site yet were skipped` : ""}.${r.kept ? ` The list you had is saved as "${r.kept}".` : ""}`);
    });

  const saveNew = () =>
    run(async () => {
      const cur = await currentItems(characterId);
      if (cur.error) return cur.error;
      if (!cur.items.length) return "The list is empty - pick some items first.";
      const r = await saveLoadout({ characterId, name, kind, items: cur.items, source: "Saved from the Pre-BiS list" });
      if (r.error) return r.error;
      if (r.loadout) {
        // A BiS copy of your Pre-BiS list doesn't turn that list into BiS
        const err = kind === inUse ? await setActive(characterId, r.loadout.id) : null;
        if (err) return err;
        setPick(r.loadout.id);
      }
      setMode("idle");
      setMessage(`Saved "${r.loadout?.name}".${kind === inUse ? "" : ` Load it to change its items; the list below is still your ${KIND_LABEL[inUse]} list.`}`);
    });

  const overwrite = () =>
    run(async () => {
      if (!chosen) return;
      const cur = await currentItems(characterId);
      if (cur.error) return cur.error;
      if (!window.confirm(`Overwrite "${chosen.name}" with the ${cur.items.length} items in the list below?`)) return;
      const err = await updateLoadout(chosen.id, { items: cur.items });
      if (err) return err;
      if (chosen.kind === inUse) {
        const err = await setActive(characterId, chosen.id);
        if (err) return err;
      }
      setMessage(`Updated "${chosen.name}".`);
    });

  const rename = () =>
    run(async () => {
      if (!chosen) return;
      const err = await updateLoadout(chosen.id, { name, kind });
      if (err) return err;
      setMode("idle");
    });

  const remove = () =>
    run(async () => {
      if (!chosen) return;
      if (chosen.active && chosen.kind === "bis") return "That's the list in use. Load another one first, then delete it.";
      if (!window.confirm(`Delete the "${chosen.name}" loadout? The list below stays as it is.`)) return;
      const err = await deleteLoadout(chosen.id);
      if (err) return err;
      setPick("");
    });

  const btn = "rounded px-2 py-1 text-white disabled:opacity-50";
  return (
    <div className="mt-2 space-y-2 rounded bg-neutral-900/60 p-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-gray-400">Loadouts</span>
        {list.length ? (
          <>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Saved loadout" className="max-w-[16rem] rounded border border-neutral-600 bg-neutral-900 px-2 py-1">
              {list.map((l) => (
                <option key={l.id} value={l.id}>
                  {KIND_LABEL[l.kind]}: {l.name}
                  {l.active ? " (in use)" : ""}
                </option>
              ))}
            </select>
            <button type="button" disabled={busy || !chosen} onClick={load} className={`${btn} bg-blue-600`}>
              Load
            </button>
            <button type="button" disabled={busy || !chosen} onClick={overwrite} className={`${btn} bg-neutral-700`} title="Save the list below over this loadout">
              Update
            </button>
            <button
              type="button"
              disabled={busy || !chosen}
              onClick={() => {
                setMode(mode === "rename" ? "idle" : "rename");
                setName(chosen?.name ?? "");
                setKind(chosen?.kind ?? "prebis");
              }}
              className={`${btn} bg-neutral-700`}
            >
              Rename
            </button>
            <button type="button" disabled={busy || !chosen} onClick={remove} className={`${btn} bg-neutral-700 hover:bg-red-800`}>
              Delete
            </button>
          </>
        ) : (
          <span className="text-gray-500">None saved yet.</span>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "new" ? "idle" : "new");
            setName("");
            setKind(inUse);
          }}
          className={`${btn} bg-green-700`}
        >
          Save list as…
        </button>
      </div>
      {mode !== "idle" ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void (mode === "new" ? saveNew() : rename());
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Name, e.g. Raid night BiS"
            aria-label="Loadout name"
            className="min-w-[12rem] flex-1 rounded border border-neutral-600 bg-neutral-900 px-2 py-1"
          />
          <select value={kind} onChange={(e) => setKind(e.target.value as LoadoutKind)} aria-label="Loadout kind" className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1">
            <option value="prebis">Pre-BiS</option>
            <option value="bis">BiS</option>
          </select>
          <button type="submit" disabled={busy || !name.trim()} className={`${btn} bg-green-700`}>
            {mode === "new" ? "Save" : "Rename"}
          </button>
          <button type="button" onClick={() => setMode("idle")} className="text-gray-400 hover:underline">
            Cancel
          </button>
        </form>
      ) : null}
      {message ? <p className="text-gray-300">{message}</p> : null}
    </div>
  );
}
