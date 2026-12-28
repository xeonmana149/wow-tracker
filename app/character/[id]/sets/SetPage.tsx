"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { GEAR_SLOTS, LIST_NAME } from "../../../../lib/bisSlots";
import { MAX_SETS, NEW_SLOT, progressOf, slotState, type GearSet, type SetSlot, type SetsView, type SlotState } from "../../../../lib/gearSets";
import type { GoalAction } from "../../../../lib/goalTypes";
import { iconUrlForFileId, wowIconUrl } from "../../../../lib/icons";
import { supabase } from "../../../../lib/supabase";
import { ItemIcon, itemHref, Money } from "../../../auction/ui";
import GoalNext from "../../../GoalNext";
import type { ListsByKind } from "./Loadouts";
import EatCard from "./EatCard";
import { hasFull, planOf } from "./plan";
import SetForm from "./SetForm";
import SlotEditor, { type Suggest } from "./SlotEditor";
import TalentCard from "./TalentCard";
import { cheapest, needsOf, newSetId, noWay, saveBuild, saveSet, useActions, useSources, type BuildDraft } from "./useSets";

const MAX_PINS = 3;

// What to call a slot's state, and its colour
export function stateText(st: SlotState, chosen: boolean): { text: string; cls: string; title?: string } {
  if (!chosen) return { text: "Not chosen", cls: "text-gray-400" };
  if (st.item === "other") return { text: `On ${st.who}`, cls: "text-sky-300", title: "Another of your characters has it, and it isn't soulbound" };
  if (!st.got) return { text: "Missing", cls: "text-red-300" };
  if (st.ench === "missing") return { text: "Needs enchant", cls: "text-yellow-300" };
  if (st.ench === "unknown") return { text: "Check enchant", cls: "text-yellow-300", title: "They have it, but the enchant hasn't been seen. Equip it or keep it in your bags for a sync, or tick it off under Details." };
  if (st.item === "alt") return { text: "Has another", cls: "text-purple-300", title: "They have one of the items that would do as well" };
  if (st.item === "had") return { text: "✓ Had it", cls: "text-green-200/70", title: "Not worn or in their bags at the last sync. It may be in the bank, or gone." };
  return { text: "✓ Ready", cls: "text-green-400" };
}
const fromText = (a: GoalAction | undefined) =>
  !a ? "" : a.at ? [a.at.place, a.at.boss ?? (a.at.quest ? `quest: ${a.at.quest}` : "")].filter(Boolean).join(" · ") : a.buy ? "On the auction house" : a.vendor ? `Sold by ${a.vendor.name}` : a.craft ? `Crafted (${a.craft.prof})` : "No known way to get it yet";

export function Bar({ label, n }: { label: string; n: [number, number] }) {
  const full = n[1] > 0 && n[0] === n[1];
  return (
    <div className="min-w-0 flex-1">
      <p className="flex justify-between text-xs text-gray-300"><span>{label}</span><span>{n[0]}/{n[1]}</span></p>
      <div className="mt-1 h-1.5 overflow-hidden rounded bg-neutral-950"><div className={`h-full ${full ? "bg-green-500" : "bg-amber-500"}`} style={{ width: `${n[1] ? (100 * n[0]) / n[1] : 0}%` }} /></div>
    </div>
  );
}

export default function SetPage({ set, view, spec, lists, saving, put, drop, putBuild, go }: {
  set: GearSet; view: SetsView; spec: string | null; lists: ListsByKind; saving: boolean; put: (s: GearSet) => Promise<void>; drop: (id: string) => void; putBuild: (b: BuildDraft, attach?: string) => Promise<void>; go: (id: string) => void;
}) {
  const { mine, character } = view;
  const [edit, setEdit] = useState(false);
  const [only, setOnly] = useState(false);
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState("");
  const needs = useMemo(() => needsOf(set, view.have), [set, view.have]);
  const actions = useActions(needs.filter((n) => n.kind === "item").map((n) => n.id), character.faction, character.name);
  const sources = useSources(actions ? needs.filter((n) => n.kind === "item" && noWay(actions[n.id])).map((n) => n.id) : [], character.faction);
  const progress = progressOf(set, view.have);
  const slots = GEAR_SLOTS.filter((s) => set.slots[s]);
  const shown = slots.filter((s) => !only || !slotState(set.slots[s], view.have).ready);
  const left = GEAR_SLOTS.filter((s) => !set.slots[s]);
  const change = (slot: string, s: SetSlot | null) => {
    const next = { ...set.slots };
    if (s) next[slot] = s;
    else delete next[slot];
    void put({ ...set, slots: next });
  };
  const suggest = (slot: string): Suggest[] => (["prebis", "bis"] as const).flatMap((k) => {
    const i = lists[k]?.items.find((x) => x.slot === slot);
    return i ? [{ list: LIST_NAME[k], id: i.id, name: i.name, color: i.color, icon: iconUrlForFileId(i.icon) ?? (i.iconName ? wowIconUrl(i.iconName) : null) }] : [];
  });
  const pins = view.sets.filter((s) => s.pin && s.id !== set.id).length;
  const twoHand = !!set.slots["Main Hand"]?.id && view.items[set.slots["Main Hand"].id]?.twoHand && !!set.slots["Off Hand"]?.id;
  const tool = "text-xs text-amber-300 hover:underline disabled:text-gray-500 disabled:no-underline";

  if (edit)
    return <SetForm set={set} has={{ prebis: false, bis: false }} busy={false} onCancel={() => setEdit(false)} onSave={(d) => { void put({ ...set, ...d }); setEdit(false); }} />;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className="min-w-0 self-start rounded bg-neutral-800 p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="min-w-0 break-words text-xl font-bold"><span aria-hidden>{set.icon}</span> {set.name}</h2>
          {mine && <button type="button" onClick={() => setEdit(true)} className="text-sm text-amber-300 hover:underline">Edit</button>}
          <label className="ml-auto flex items-center gap-1.5 text-sm text-gray-300"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="accent-amber-500" /> Missing only</label>
        </div>
        {set.about && <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-300">{set.about}</p>}
        <div className="mt-3 flex gap-4"><Bar label="Gear" n={progress.gear} />{progress.enchants[1] > 0 && <Bar label="Enchants" n={progress.enchants} />}</div>
        <ul className="mt-3 flex flex-col gap-1">
          {shown.map((slot) => {
            const s = set.slots[slot];
            const st = slotState(s, view.have);
            const item = s.id ? view.items[s.id] : undefined;
            const e = s.ench ? view.enchants[`${slot}|${s.ench}`] : undefined;
            const state = stateText(st, !!s.id);
            const isOpen = openSlot === slot;
            const enchOn = st.ench === "on";
            return (
              <li key={slot} className="rounded border border-neutral-700/60 bg-neutral-900/70">
                <div className="flex items-center gap-3 p-2">
                  <ItemIcon src={item?.icon ?? null} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] uppercase tracking-wide text-gray-500">{slot}{s.lock && <span title="Locked"> 🔒</span>}</p>
                    {s.id ? <Link href={itemHref(s.id)} data-wowhead={`item=${s.id}&domain=forever`} className="block truncate font-semibold hover:underline" style={{ color: item?.color }}>{item?.name ?? (saving ? "Loading…" : `Item ${s.id}`)}</Link> : <p className="text-gray-400">Nothing chosen yet</p>}
                    {s.ench && <p className={`text-xs ${enchOn ? "text-[#1eff00]" : "text-gray-300"}`}>{enchOn ? "✓ " : ""}{e?.label ?? "Enchant"}{!enchOn && st.got && e && e.option.cost !== null ? <span className="text-gray-400"> · <Money c={e.option.cost} /></span> : null}</p>}
                    {s.id && !st.got && st.item !== "other" && <p className="truncate text-xs text-gray-400">{actions ? (sources[s.id] ?? fromText(actions[s.id])) : "…"}</p>}
                    {st.item === "alt" && st.use && <p className="truncate text-xs text-gray-400">Has {view.items[st.use]?.name ?? "another item"}</p>}
                    {s.note && <p className="break-words text-xs italic text-gray-400">{s.note}</p>}
                  </div>
                  <span title={state.title} className={`shrink-0 text-right text-xs font-semibold ${state.cls}`}>{state.text}</span>
                  {(mine || !st.ready) && <button type="button" aria-expanded={isOpen} aria-label={`${mine ? "Change" : "More about"} ${slot}`} onClick={() => setOpenSlot(isOpen ? null : slot)} className="shrink-0 rounded border border-neutral-600 px-2 py-1 text-xs hover:border-amber-500/60 hover:text-amber-200">{isOpen ? "Close" : mine ? "Change" : "More"}</button>}
                </div>
                {isOpen && s.id && !st.got && actions?.[s.id] && !sources[s.id] && <div className="border-t border-neutral-800 p-3"><GoalNext action={actions[s.id]} buy /></div>}
                {isOpen && e && st.ench !== "on" && st.ench !== "none" && <EnchantHelp option={e.option} />}
                {isOpen && mine && <SlotEditor key={s.id ?? 0} slot={slot} s={s} set={set} view={view} spec={spec} suggest={suggest(slot)} onChange={(x) => change(slot, x)} onRemove={() => { setOpenSlot(null); change(slot, null); }} />}
              </li>
            );
          })}
          {!shown.length && <li className="text-sm text-gray-400">{slots.length ? "Nothing is missing. This set is ready." : mine ? "No slots yet. Add the ones this set needs." : "Nothing chosen yet."}</li>}
        </ul>
        {twoHand && <p className="mt-2 text-xs text-yellow-300">The main hand is a two-hander, so the off hand can&apos;t be worn with it and isn&apos;t counted in the totals.</p>}
        {mine && left.length > 0 && (
          <select aria-label="Add a slot" value="" onChange={(ev) => { const slot = ev.target.value; if (slot) { change(slot, NEW_SLOT); setOnly(false); setOpenSlot(slot); } }} className="mt-3 rounded border border-neutral-600 bg-neutral-950 px-2 py-1.5 text-sm">
            <option value="">+ Add slot</option>
            {left.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-700 pt-3">
          {mine && <button type="button" className={tool} disabled={!set.pin && pins >= MAX_PINS} title={!set.pin && pins >= MAX_PINS ? `Up to ${MAX_PINS} sets can be pinned` : undefined} onClick={() => put({ ...set, pin: !set.pin })}>{set.pin ? "Unpin from dashboard" : "Pin to dashboard"}</button>}
          {mine && <button type="button" className={tool} disabled={view.sets.length >= MAX_SETS} onClick={() => { const copy = { ...set, id: newSetId(), name: `${set.name.slice(0, 52)} (copy)`, pin: false }; void put(copy); go(copy.id); }}>Duplicate</button>}
          <button type="button" className={tool} onClick={() => navigator.clipboard.writeText(`${location.origin}/gear?who=${character.id}&set=${set.id}`).then(() => setSaid("Link copied."), () => setSaid("Couldn't copy the link."))}>Copy link</button>
          <CompareWith set={set} view={view} />
          {!mine && <CopyToMine set={set} view={view} say={setSaid} />}
          {mine && (sure ? (
            <span className="flex items-center gap-2 text-xs"><span>Delete this set for good?</span><button type="button" className="text-red-300 hover:underline" onClick={() => drop(set.id)}>Delete</button><button type="button" className="text-gray-300 hover:underline" onClick={() => setSure(false)}>Keep it</button></span>
          ) : <button type="button" className="text-xs text-red-300 hover:underline" onClick={() => setSure(true)}>Delete</button>)}
          {said && <span role="status" className="text-xs text-gray-300">{said}</span>}
        </div>
        {mine && view.bags === null && <p className="mt-3 text-xs text-gray-500">Only gear you wear or have worn is known so far. Your bags are checked from your next sync.</p>}
      </section>
      <Side set={set} view={view} needs={needs} actions={actions} go={go} talents={<><TalentCard set={set} view={view} saving={saving} put={put} putBuild={putBuild} go={go} /><EatCard set={set} view={view} put={put} /></>} />
    </div>
  );
}

export function EnchantHelp({ option: o }: { option: SetsView["enchants"][string]["option"] }) {
  return (
    <div className="border-t border-neutral-800 p-3 text-xs text-gray-300">
      <p><b className="text-[#1eff00]">{o.label}</b> <span className="text-gray-400">{o.name}{o.from ? ` · ${o.from}` : ""}</span></p>
      {o.mats.length > 0 && <p className="mt-1">{o.mats.map((m) => `${m.n} ${m.name}`).join(", ")}{o.cost !== null ? <> · <Money c={o.cost} /></> : null}</p>}
      {o.short.length > 0 && <p className="mt-1 text-yellow-300">Not enough for sale: {o.short.join(", ")}</p>}
      {o.by === "enchanter" && <p className="mt-1">{o.makers.length ? `${o.makers.join(", ")} can put it on.` : "Nobody here knows this enchant yet."}</p>}
    </div>
  );
}

function CompareWith({ set, view }: { set: GearSet; view: SetsView }) {
  const router = useRouter();
  const others = view.sets.filter((s) => s.id !== set.id);
  return (
    <select aria-label="Compare this set" value="" onChange={(e) => { if (e.target.value) router.push(`/character/${view.character.id}/compare?a=${e.target.value}&b=g-${set.id}`); }} className="max-w-44 rounded border border-neutral-600 bg-neutral-950 px-1.5 py-1 text-xs">
      <option value="">Compare with…</option>
      <option value="worn">What&apos;s worn now</option>
      <option value="prebis">Own list</option>
      {others.map((s) => <option key={s.id} value={`g-${s.id}`}>{s.name}</option>)}
    </select>
  );
}

// A friend's set onto one of your own characters
function CopyToMine({ set, view, say }: { set: GearSet; view: SetsView; say: (s: string) => void }) {
  const [to, setTo] = useState<{ id: string; name: string; class: string }[] | null>(null);
  async function start() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return say("Log in to copy this set.");
    const r = await supabase.from("characters").select("id, name, class").eq("user_id", data.session.user.id).order("level", { ascending: false });
    if (r.error || !r.data?.length) return say("You don't have a character here yet.");
    setTo(r.data);
  }
  async function copy(c: { id: string; name: string; class: string }) {
    const slots = Object.fromEntries(Object.entries(set.slots).map(([k, s]) => [k, { ...s, have: null, done: false, lock: false }]));
    // Its talents too, when they're for the same class
    const build = c.class === view.character.cls ? view.builds.find((b) => b.id === set.talents) : undefined;
    const mine = build ? { id: newSetId(), name: build.name, code: build.code } : null;
    const got = mine ? await saveBuild(c.id, mine) : null;
    const r = await saveSet(c.id, { ...set, id: newSetId(), slots, talents: mine && got && "view" in got ? mine.id : null, pin: false });
    setTo(null);
    say("error" in r ? r.error : `Copied to ${c.name}.`);
  }
  return to ? (
    <select autoFocus aria-label="Copy to which character" value="" onChange={(e) => { const c = to.find((x) => x.id === e.target.value); if (c) void copy(c); }} className="rounded border border-neutral-600 bg-neutral-950 px-1.5 py-1 text-xs">
      <option value="">Copy to…</option>
      {to.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  ) : <button type="button" onClick={start} className="text-xs text-amber-300 hover:underline">Copy to my character</button>;
}

const num = (n: number) => String(Math.round(n * 10) / 10);

function Side({ set, view, needs, actions, go, talents }: { talents: React.ReactNode; set: GearSet; view: SetsView; needs: ReturnType<typeof needsOf>; actions: Record<number, GoalAction> | null; go: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const can = hasFull(view);
  const [want, setWant] = useState<boolean | null>(null); // null: full when a build or consumables are attached
  const full = can && (want ?? (!!set.talents || set.eats.length > 0));
  const plan = useMemo(() => planOf(set, view, full), [set, view, full]);
  const live = !view.builds.some((b) => b.id === set.talents);
  const lead = plan.rows.filter((r) => r.lead);
  const changed = plan.rows.filter((r) => !r.lead && r.from !== r.to);
  const rows = all ? plan.rows : [...lead, ...changed.slice(0, Math.max(4, 12 - lead.length))];
  const items = needs.filter((n) => n.kind === "item");
  const enchants = needs.filter((n) => n.kind === "enchant");
  const costs = [...items.map((n) => cheapest(actions?.[n.id])), ...enchants.map((n) => view.enchants[`${n.slot}|${n.id}`]?.option.cost ?? null)];
  const cost = costs.reduce<number>((t, c) => t + (c ?? 0), 0);
  const unpriced = costs.filter((c) => c === null).length;
  const chosen = Object.values(set.slots).some((s) => s.id);
  const some = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return (
    <div className="min-w-0 space-y-4">
      {talents}
      <section className="rounded bg-neutral-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Stat totals</h2>
          <div role="group" aria-label="What to add up" className="flex overflow-hidden rounded border border-neutral-700 text-xs">
            {([[false, "Gear only"], [true, "Full build"]] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={full === v} disabled={v && !can} title={v && !can ? "Needs a sync with the addon, for the character sheet and talents" : undefined} onClick={() => setWant(v)} className={`px-2 py-1 disabled:opacity-40 ${full === v ? "bg-amber-900/60 font-semibold text-amber-100" : "bg-neutral-900 text-gray-300"}`}>{label}</button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-gray-400">
          {full
            ? `An estimate of the whole character: the last synced sheet, with this set's gear, enchants${set.eats.length ? ", consumables" : ""} and ${live ? "the talents they have now" : "talent build"}. Potions and effects that only work some of the time aren't added.`
            : "From gear and its enchants."}{" "}Slots this set leaves alone keep what&apos;s worn now.
        </p>
        {rows.length > 0 && (
          <table className="mt-2 w-full text-sm">
            <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-normal">Stat</th><th className="py-1 text-right font-normal">Equipped</th><th className="py-1 text-right font-normal">Planned</th><th className="w-14 py-1 text-right font-normal">Change</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const d = Math.round((r.to - r.from) * 10) / 10;
                return (
                  <tr key={r.key} className="border-t border-neutral-700/60">
                    <th scope="row" className={`py-1 pr-2 text-left font-normal ${r.lead ? "text-amber-200" : "text-gray-300"}`}>{r.label}{r.want !== null && <span className={`block text-xs ${r.to >= r.want ? "text-green-400" : "text-gray-400"}`}>{r.to >= r.want ? "✓ " : ""}Target {num(r.want)}{r.unit}</span>}</th>
                    <td className="py-1 text-right tabular-nums text-gray-300">{num(r.from)}{r.unit}</td>
                    <td className="py-1 text-right tabular-nums">{num(r.to)}{r.unit}</td>
                    <td className={`py-1 text-right tabular-nums ${d > 0 ? "text-green-400" : d < 0 ? "text-red-300" : "text-gray-500"}`}>{d > 0 ? "+" : d < 0 ? "−" : ""}{d ? num(Math.abs(d)) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!rows.length && <p className="mt-2 text-sm text-gray-400">{chosen ? "Nothing changes from what's worn now." : "Choose some items to see what they add up to."}</p>}
        {(all || plan.rows.length > rows.length) && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-xs text-amber-300 hover:underline">{all ? "Show less" : "Show every stat"}</button>}
      </section>
      {plan.totals.sets.length > 0 && (
        <section className="rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Set bonuses</h2>
          {plan.totals.sets.map((s) => (
            <div key={s.name} className="mt-2 text-sm">
              <p className="text-amber-200">{s.name} <span className="text-gray-400">{s.have}{s.max ? `/${s.max}` : ""}</span></p>
              <ul className="text-xs">
                {s.bonuses.map((b) => <li key={`${b.pieces}${b.text}`} className={b.active ? "text-green-400" : "text-gray-400"}>{b.active ? "✓" : "•"} {b.pieces} pieces: {b.text}{b.active ? "" : ` (${b.pieces - s.have} more needed)`}</li>)}
              </ul>
            </div>
          ))}
        </section>
      )}
      {plan.totals.effects.length > 0 && (
        <section className="rounded bg-neutral-800 p-4">
          <h2 className="font-bold">Special effects</h2>
          <p className="mt-1 text-xs text-gray-400">These only work some of the time, so they aren&apos;t in the totals.</p>
          <ul className="mt-2 space-y-1.5 text-xs">{plan.totals.effects.map((e, i) => <li key={i}><b className="text-gray-200">{e.name}</b> <span className="text-gray-300">{e.text}</span></li>)}</ul>
        </section>
      )}
      <section className="rounded bg-neutral-800 p-4">
        <h2 className="font-bold">Still to get</h2>
        <p className="mt-1 text-sm text-gray-300">{needs.length ? `${[items.length ? some(items.length, "item") : "", enchants.length ? some(enchants.length, "enchant") : ""].filter(Boolean).join(" and ")} remaining.` : chosen ? "You have everything in this set." : "Nothing chosen yet."}</p>
        {needs.length > 0 && actions && cost > 0 && <p className="mt-1 text-sm text-gray-300">About <Money c={cost} />{unpriced > 0 ? ` for what can be bought. ${unpriced} can't be, or ${unpriced === 1 ? "has" : "have"} no price.` : " in all."}</p>}
        <button type="button" onClick={() => go("all")} className="mt-2 text-sm text-amber-300 hover:underline">Everything missing, by place →</button>
      </section>
    </div>
  );
}
