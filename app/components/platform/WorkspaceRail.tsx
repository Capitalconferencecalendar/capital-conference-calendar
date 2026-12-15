"use client";

import { useEffect, useRef, useState } from "react";
import type { MyList } from "../../../lib/supabase/useMyLists";
import type { SavedView } from "../../../lib/supabase/useSavedViews";
import { selectionMembership } from "../../../lib/selectionMembership";
import { nextScheduledEventDate, type DatedScheduleEvent } from "../../../lib/schedulePresentation";
import styles from "./WorkspaceRail.module.css";

type Status = "loading" | "anonymous" | "ready" | "error";
type Mutation = (ids: string[]) => Promise<boolean | string[]>;
type ListMutation = (listId: string, ids: string[]) => Promise<boolean>;

export type WorkspaceRailProps = {
  selectedIds: string[];
  onClearSelection: () => void;
  onProcessed?: (ids: string[]) => void;
  onCreateList: () => void;
  schedule: { ids: string[]; status: Status; busy: boolean; add: Mutation; remove: Mutation; view: () => void; events?: DatedScheduleEvent[] | null };
  lists: {
    items: MyList[]; status: Status; busy: boolean;
    create: (name: string, ids: string[]) => Promise<string | null>;
    add: ListMutation; remove: ListMutation; view: (id: string) => void;
    rename: (id: string, name: string) => Promise<boolean>;
    delete: (id: string) => Promise<boolean>;
    share?: (id: string) => void;
  };
  views: {
    items: SavedView[]; status: Status; busy: boolean;
    create: () => void; view: (view: SavedView) => void;
    rename: (id: string, name: string) => Promise<boolean>;
    delete: (id: string) => Promise<boolean>;
  };
};

function SectionIcon({ kind }: { kind: "schedule" | "list" | "view" }) {
  const common = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (kind === "schedule") return <svg {...common}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 9h18" /></svg>;
  if (kind === "list") return <svg {...common}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
  return <svg {...common}><path d="M6 3h12v18l-6-4-6 4z" /></svg>;
}

function ActionIcon({ kind }: { kind: "add" | "remove" | "view" | "delete" }) {
  if (kind === "add" || kind === "remove") return <span aria-hidden="true">{kind === "add" ? "+" : "−"}</span>;
  if (kind === "delete") return <span aria-hidden="true">×</span>;
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h13m-5-5 5 5-5 5" /></svg>;
}

function InlineName({ name, kind, onSave, onError }: { name: string; kind: string; onSave: (name: string) => Promise<boolean>; onError: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);

  useEffect(() => { if (editing) { inputRef.current?.focus(); inputRef.current?.select(); } }, [editing]);
  const commit = () => {
    if (cancelRef.current) { cancelRef.current = false; return; }
    setEditing(false);
    const next = draft.trim();
    if (!next) { setDraft(name); onError(`${kind} name cannot be empty.`); return; }
    if (next === name) return;
    setSaving(true);
    void onSave(next).then((saved) => {
      if (!saved) { setDraft(name); onError(`Could not rename ${kind.toLowerCase()}.`); }
    }).catch(() => { setDraft(name); onError(`Could not rename ${kind.toLowerCase()}.`); }).finally(() => setSaving(false));
  };

  return editing ? <input ref={inputRef} className={styles.nameInput} aria-label={`Rename ${kind} ${name}`} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") { cancelRef.current = true; setDraft(name); setEditing(false); }
  }} /> : <button type="button" className={styles.nameButton} title={`Rename ${name}`} disabled={saving} onClick={() => { cancelRef.current = false; setDraft(name); setEditing(true); }}>{name}</button>;
}

function SquareAction({ kind, name, disabled, onClick }: { kind: "add" | "remove" | "view" | "delete"; name: string; disabled?: boolean; onClick: () => void }) {
  const label = kind === "view" ? `View ${name}` : kind === "delete" ? `Delete ${name}` : `${kind === "add" ? "Add selected events to" : "Remove selected events from"} ${name}`;
  return <button type="button" className={styles.squareAction} data-kind={kind} aria-label={label} title={label} disabled={disabled} onClick={onClick}><ActionIcon kind={kind} /></button>;
}

export default function WorkspaceRail({ selectedIds, onCreateList, onProcessed, schedule, lists, views }: WorkspaceRailProps) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [scheduleDetails, setScheduleDetails] = useState<{ key: string; events: DatedScheduleEvent[]; error: boolean } | null>(null);
  const scheduleIdsKey = schedule.ids.join("\0");
  useEffect(() => {
    if (schedule.events !== undefined || schedule.status !== "ready" || !scheduleIdsKey) return;
    const controller = new AbortController();
    const hydrate = async () => {
      try {
        const events: DatedScheduleEvent[] = [];
        for (let index = 0; index < schedule.ids.length; index += 25) {
          const params = new URLSearchParams({ scheduleDetails: "1" });
          schedule.ids.slice(index, index + 25).forEach((id) => params.append("eventId", id));
          const response = await fetch(`/api/events?${params}`, { signal: controller.signal });
          if (!response.ok) throw new Error("Could not load schedule dates.");
          const page = await response.json() as { events: DatedScheduleEvent[] };
          events.push(...page.events);
        }
        if (!controller.signal.aborted) setScheduleDetails({ key: scheduleIdsKey, events, error: false });
      } catch {
        if (!controller.signal.aborted) setScheduleDetails({ key: scheduleIdsKey, events: [], error: true });
      }
    };
    void hydrate();
    return () => controller.abort();
  }, [schedule.status, scheduleIdsKey, schedule.events]);
  const busy = working || schedule.busy || lists.busy || views.busy;
  const scheduleDelta = selectionMembership(selectedIds, schedule.ids);
  const scheduleEvents = schedule.events ?? (scheduleDetails?.key === scheduleIdsKey && !scheduleDetails.error ? scheduleDetails.events : null);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const nextDate = scheduleEvents ? nextScheduledEventDate(scheduleEvents, today) : null;
  const nextEventLabel = schedule.status === "ready" && !schedule.ids.length ? "No upcoming events"
    : schedule.status === "loading" || (schedule.status === "ready" && scheduleEvents === null && scheduleDetails?.key !== scheduleIdsKey) ? "Loading next event..."
    : schedule.status !== "ready" ? "Date unavailable"
    : scheduleDetails?.error && schedule.events === undefined ? "Date unavailable"
    : nextDate ? new Date(`${nextDate}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "No upcoming events";
  const run = async (label: string, ids: string[], action: () => Promise<boolean | string[]>) => {
    setWorking(true);
    setMessage("");
    try {
      const result = await action();
      const processed = Array.isArray(result) ? result : result ? ids : [];
      const complete = Array.isArray(result) ? processed.length === ids.length : result;
      if (complete && ids.length) onProcessed?.(ids);
      else if (processed.length) onProcessed?.(processed);
      setMessage(complete ? label : processed.length
        ? `${processed.length} event${processed.length === 1 ? "" : "s"} updated; the remaining selection was retained.`
        : "Could not update your workspace. Try again.");
    }
    catch { setMessage("Could not update your workspace. Try again."); }
    finally { setWorking(false); }
  };

  return <div className={styles.workspace}>
    <section className={styles.scheduleRow} aria-label="Schedule">
      <span className={styles.scheduleIcon}><SectionIcon kind="schedule" /></span>
      <div className={styles.scheduleIdentity}>
        <strong className={styles.scheduleTitle}>Schedule</strong>
        <span className={styles.nextEvent}>Next Event: <span>{nextEventLabel}</span></span>
      </div>
      <span className={styles.scheduleCount}><strong>{schedule.status === "loading" ? "…" : schedule.status === "error" ? "–" : schedule.ids.length}</strong><small>events</small></span>
      <div className={styles.actions}>
        <SquareAction kind="add" name="Schedule" disabled={busy || !scheduleDelta.add.length} onClick={() => void run(`${scheduleDelta.add.length} event${scheduleDelta.add.length === 1 ? "" : "s"} added to Schedule.`, scheduleDelta.add, () => schedule.add(scheduleDelta.add))} />
        <SquareAction kind="remove" name="Schedule" disabled={busy || !scheduleDelta.remove.length} onClick={() => void run(`${scheduleDelta.remove.length} event${scheduleDelta.remove.length === 1 ? "" : "s"} removed from Schedule.`, scheduleDelta.remove, () => schedule.remove(scheduleDelta.remove))} />
        <SquareAction kind="view" name="Schedule" onClick={schedule.view} />
      </div>
    </section>
    <section className={styles.group} data-tone="teal" aria-label="Lists">
      <h3><span className={styles.headingLabel}><SectionIcon kind="list" /> Lists <button type="button" className={styles.headingAdd} aria-label="Create List" title="Create List" onClick={onCreateList}>+</button></span><span>{lists.status === "loading" ? "…" : lists.items.length}</span></h3>
      {lists.status === "error" ? <p>Lists is unavailable.</p> : lists.status === "anonymous" ? <p>Sign in to manage Lists.</p> : lists.status === "ready" && !lists.items.length ?
        <button type="button" className={styles.empty} onClick={onCreateList}>+ Create a List</button> : null}
      {lists.items.map((list) => {
        const delta = selectionMembership(selectedIds, list.eventIds);
        return <div className={styles.card} key={list.id}>
          <InlineName name={list.name} kind="List" onSave={(name) => lists.rename(list.id, name)} onError={setMessage} />
          <span className={styles.count} title={`${list.eventIds.length} events`}>{list.eventIds.length}</span>
          <div className={styles.actions}>
            <SquareAction kind="add" name={list.name} disabled={busy || !delta.add.length} onClick={() => void run(`${delta.add.length} event${delta.add.length === 1 ? "" : "s"} added to ${list.name}.`, delta.add, () => lists.add(list.id, delta.add))} />
            <SquareAction kind="remove" name={list.name} disabled={busy || !delta.remove.length} onClick={() => void run(`${delta.remove.length} event${delta.remove.length === 1 ? "" : "s"} removed from ${list.name}.`, delta.remove, () => lists.remove(list.id, delta.remove))} />
            <SquareAction kind="view" name={list.name} onClick={() => lists.view(list.id)} />
          </div>
        </div>;
      })}
    </section>
    <section className={styles.group} data-tone="purple" aria-label="Saved Filter Sets">
      <h3><span className={styles.headingLabel}><SectionIcon kind="view" /> Saved Filter Sets <button type="button" className={styles.headingAdd} aria-label="Save Filter Set" title="Save Filter Set" onClick={views.create}>+</button></span><span>{views.status === "loading" ? "…" : views.items.length}</span></h3>
      {views.status === "error" ? <p>Saved Filter Sets is unavailable.</p> : views.status === "anonymous" ? <p>Sign in to manage Saved Filter Sets.</p> : views.status === "ready" && !views.items.length ?
        <button type="button" className={styles.empty} onClick={views.create}>+ Save Filter Set</button> : null}
      {views.items.map((view) => <div className={styles.card} key={view.id}>
        <InlineName name={view.name} kind="Filter Set" onSave={(name) => views.rename(view.id, name)} onError={setMessage} />
        <div className={styles.actions}>
          <SquareAction kind="view" name={`Filter Set ${view.name}`} onClick={() => views.view(view)} />
          <SquareAction kind="delete" name={`Filter Set ${view.name}`} disabled={busy} onClick={() => {
            setWorking(true);
            setMessage("");
            void views.delete(view.id).then((deleted) => {
              if (deleted) setMessage("Filter set deleted.");
            }).catch(() => setMessage("Could not delete this filter set. Try again."))
              .finally(() => setWorking(false));
          }} />
        </div>
      </div>)}
    </section>
    {message ? <div className={styles.message} role="status">{message}</div> : null}
  </div>;
}
