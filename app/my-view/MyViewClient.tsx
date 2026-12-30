"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import AddToCalendar from "../components/AddToCalendar";
import { useFeedbackSelection } from "../components/FeedbackSelection";
import ControlPanel from "../components/platform/ControlPanel";
import ContextHelpIcon from "../components/platform/ContextHelpIcon";
import DiscoveryEventCard from "../components/platform/DiscoveryEventCard";
import { trackWebsiteActivity } from "../../lib/websiteActivityClient";
import FilterMatchingControl from "../components/platform/FilterMatchingControl";
import SharedFilterRail, { type PlatformFiltersState, type PlatformFilterOptions, type PlatformFilterSection, type PlatformFilterKey } from "../components/platform/SharedFilterRail";
import type { DiscoveryEvent, DiscoveryPage } from "../../lib/discoveryDataset";
import { buildEventLink, discoveryCardTags, toDateRangeParts, uniqueTrackedEventIds } from "../../lib/discoveryCardHelpers";
import type { DiscoveryCardMarketContext } from "../../lib/discoveryCardMarketContext";
import type { SavedView, SavedViewFilters } from "../../lib/supabase/useSavedViews";
import { useEventSchedule, type ScheduleParticipation } from "../../lib/supabase/useEventSchedule";
import { audienceMarks, participationMarks, selectedAudienceMarks, selectedParticipationMarks } from "../../lib/schedulePlanningMarks";
import { PlanningGlyph, PlanningMark, planningTone } from "../components/platform/SchedulePlanningMark";
import { useMyLists } from "../../lib/supabase/useMyLists";
import { useSavedViews } from "../../lib/supabase/useSavedViews";
import { createSupabaseBrowserClient } from "../../lib/supabase/browser";
import { buildSelectedEventsMailto } from "../../lib/shareSelectedEvents";
import { excludeProcessedSelection } from "../../lib/selectionMembership";
import { promoteTrackedEvent } from "../../lib/supabase/promoteTrackedEvent";
import { nextScheduledEvent, overlappingScheduleEvents, scheduleDateLabel, scheduledEventRange, scheduledStartsIn30Days } from "../../lib/schedulePresentation";
import { scheduleIntelligenceDetails, scheduleOverlapTimeline } from "../../lib/scheduleIntelligencePresentation";
import { CALENDAR_STATUS_CHANGED_EVENT, notifyCalendarStatusChanged, openCalendarSubscription, openListCalendarSubscription } from "../../lib/calendarSubscriptionClient";
import styles from "./MyViewClient.module.css";

type EventPage = { events: DiscoveryEvent[]; nextCursor: string | null };
type ListCardsResponse = { events: DiscoveryEvent[]; marketContext: Record<string, DiscoveryCardMarketContext> };
type DetailStatus = "idle" | "loading" | "ready" | "error";
type ScheduleFilter = "all" | "self" | "team" | "sponsoring" | "presenting" | "meetings";
type PlanningSection = "attendance" | "audience";
const blankParticipation: ScheduleParticipation = {
  isSelfAttending: false, isTeamAttending: false, isSponsoring: false, isPresenting: false, isTakingMeetings: false, targetAudiences: [],
};
const scheduleFilters: { key: ScheduleFilter; label: string; markKey?: (typeof participationMarks)[number]["key"]; matches: (entry: ScheduleParticipation) => boolean }[] = [
  { key: "all", label: "All", matches: () => true },
  { key: "self", label: "I'm attending", markKey: "isSelfAttending", matches: (entry) => entry.isSelfAttending },
  { key: "team", label: "Team attending", markKey: "isTeamAttending", matches: (entry) => entry.isTeamAttending },
  { key: "sponsoring", label: "Sponsoring", markKey: "isSponsoring", matches: (entry) => entry.isSponsoring },
  { key: "presenting", label: "Presenting", markKey: "isPresenting", matches: (entry) => entry.isPresenting },
  { key: "meetings", label: "Taking meetings", markKey: "isTakingMeetings", matches: (entry) => entry.isTakingMeetings },
];
type ToolbarIconKind = "table" | "list" | "cards" | "expand" | "collapse" | "all";

function ToolbarIcon({ kind }: { kind: ToolbarIconKind }) {
  const paths = {
    table: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11M15 9v11" /></>,
    list: <><path d="M9 6h12M9 12h12M9 18h12M3 6h2M3 12h2M3 18h2" /></>,
    cards: <><rect x="3" y="4" width="18" height="7" rx="1.5" /><rect x="3" y="14" width="18" height="7" rx="1.5" /></>,
    expand: <><path d="m6 7 6 6 6-6M6 14l6 6 6-6" /></>,
    collapse: <><path d="m6 10 6-6 6 6M6 17l6-6 6 6" /></>,
    all: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  };
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}

function InlineNameEditor({ name, kind, onRename, onError }: { name: string; kind: "list" | "view"; onRename: (name: string) => Promise<boolean>; onError: (message: string) => void }) {
  const displayKind = kind === "view" ? "filter set" : "list";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const cancelled = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) { input.current?.focus(); input.current?.select(); } }, [editing]);
  const commit = async () => {
    if (cancelled.current) { cancelled.current = false; return; }
    setEditing(false);
    const next = draft.trim();
    if (next === name) return;
    if (!next) { setDraft(name); onError(`Enter a ${displayKind} name.`); return; }
    setSaving(true);
    try {
      if (!await onRename(next)) throw new Error();
    } catch {
      setDraft(name);
      onError(`Could not rename the ${displayKind}. Try again.`);
    } finally { setSaving(false); }
  };
  return editing ? <input ref={input} className={styles.listNameInput} aria-label={`Rename ${displayKind} ${name}`} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => void commit()} onKeyDown={(event) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") { cancelled.current = true; setDraft(name); setEditing(false); }
  }} /> : <button className={styles.listNameButton} type="button" title={`Rename ${displayKind} ${name}`} disabled={saving} onClick={() => { cancelled.current = false; setDraft(name); setEditing(true); }}>{name}</button>;
}
type IntelligenceIconKind = "analytics" | "radar" | "layers" | "signal" | "users" | "feature" | "presentation" | "panels" | "network" | "exhibition" | "meeting" | "link" | "calendar" | "profile";

function IntelligenceIcon({ kind }: { kind: IntelligenceIconKind }) {
  const paths = {
    analytics: <><path d="M3 17l5-5 4 3 7-8"/><path d="M3 21h18"/></>,
    radar: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 12l5-5"/></>,
    layers: <><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
    signal: <><path d="M3 17h4l3-10 4 13 3-7h4"/></>,
    users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5"/></>,
    feature: <><circle cx="12" cy="12" r="7"/><path d="M12 8v4l3 2"/></>,
    presentation: <><path d="M3 4h18v12H3zM8 20l4-4 4 4M8 9h8M8 12h5"/></>,
    panels: <><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></>,
    network: <><circle cx="5" cy="12" r="2"/><circle cx="19" cy="7" r="2"/><circle cx="19" cy="17" r="2"/><path d="m7 11 10-3M7 13l10 3"/></>,
    exhibition: <><path d="M4 21V6l8-3 8 3v15M9 21v-5h6v5M8 9h1M15 9h1M8 12h1M15 12h1"/></>,
    meeting: <><circle cx="7" cy="8" r="2"/><circle cx="17" cy="8" r="2"/><path d="M2 19v-2a5 5 0 0 1 10 0v2M12 19v-2a5 5 0 0 1 10 0v2"/></>,
    link: <><path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/></>,
    profile: <><path d="M6 3h9l4 4v14H6zM15 3v5h4M9 12h7M9 16h7"/></>,
  };
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}

function timelineDayLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "2-digit" }).format(new Date(`${value}T00:00:00Z`));
}

function officialEventUrl(website: string) {
  const value = website.trim();
  if (!value) return "";
  try {
    const url = new URL(/^www\./i.test(value) ? `https://${value}` : value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function ParticipationEditor({ value, onChange, onSave, onCancel, saving, submitLabel }: {
  value: ScheduleParticipation; onChange: (value: ScheduleParticipation) => void;
  onSave: () => void; onCancel: () => void; saving: boolean; submitLabel: string;
}) {
  const participationFocus = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    participationFocus.current?.focus();
  }, []);

  return <div className={`${styles.participationEditor} ${styles.compactEditor}`}>
    <div className={styles.compactField} role="group" aria-label="Who's attending">
      <div className={styles.compactLegend}>Who&apos;s attending</div>
      <div className={styles.participationChoices}>
        {participationMarks.slice(0, 2).map(({ key, label, tone }, index) => <button key={key} ref={index === 0 ? participationFocus : undefined} type="button" className={`${styles.choiceChip} ${planningTone(tone)} ${value[key] ? styles.choiceSelected : ""}`} aria-pressed={value[key]} onClick={() => onChange({ ...value, [key]: !value[key] })}>{label}</button>)}
      </div>
    </div>
    <div className={styles.compactField} role="group" aria-label="Participation">
      <div className={styles.compactLegend}>Participation</div>
      <div className={styles.participationChoices}>
        {participationMarks.slice(2).map(({ key, label, tone }) => <button key={key} type="button" className={`${styles.choiceChip} ${planningTone(tone)} ${value[key] ? styles.choiceSelected : ""}`} aria-pressed={value[key]} onClick={() => onChange({ ...value, [key]: !value[key] })}>{label}</button>)}
      </div>
    </div>
    <div className={`${styles.compactField} ${styles.meetingField}`} role="group" aria-label="Looking to meet">
      <div className={styles.compactLegend}>Looking to meet</div>
      <div className={styles.participationChoices}>
        {audienceMarks.map(({ value: audience, label, tone }) => <button key={audience} type="button"
          className={`${styles.choiceChip} ${planningTone(tone)} ${value.targetAudiences.includes(audience) ? styles.choiceSelected : ""}`}
          aria-pressed={value.targetAudiences.includes(audience)}
          onClick={() => onChange({ ...value, targetAudiences: value.targetAudiences.includes(audience)
            ? value.targetAudiences.filter((item) => item !== audience) : [...value.targetAudiences, audience] })}>{label}</button>)}
      </div>
    </div>
    <div className={styles.editorActions}>
      <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      <button type="button" onClick={onSave} disabled={saving}>{saving ? "Saving..." : submitLabel}</button>
    </div>
  </div>;
}

const emptyFilters: PlatformFiltersState = {
  dateRange: "all", country: [], region: [], state: [], cities: [], sectorThemes: [],
  publicCompanySectors: [], conferenceType: [], issuerParticipation: [], targetAudience: [],
  companyParticipants: [], eventFeatures: [], accessModel: [], marketCap: [], organizer: [], marketFocus: [],
};
const emptyOptions: PlatformFilterOptions = {
  cities: [], regions: [], countries: [], states: [], themes: [], conferenceTypes: [],
  issuers: [], organizers: [], marketFocuses: [],
};
const closedSections: Record<PlatformFilterSection, boolean> = {
  dateTiming: false, location: false, marketSegments: false, participation: false, organizers: false,
};

const emptyQuickFeeds: DiscoveryPage["aggregates"]["quickFeeds"] = {
  investorConferences: 0, healthcareConferences: 0, privateMarkets: 0,
  canadaEvents: 0, upcoming30: 0, hotWeeks: 0,
};

const discoveryFilterParams: Partial<Record<PlatformFilterKey, string>> = {
  country: "country", region: "region", state: "state", cities: "city",
  sectorThemes: "industry", conferenceType: "conferenceType", marketFocus: "investmentFocus",
  marketCap: "marketCap", targetAudience: "targetAudience", companyParticipants: "companyParticipants",
  eventFeatures: "eventFeatures", accessModel: "accessModel", organizer: "organizer",
};

function dateLabel(value: string) {
  if (!value) return "Date not listed";
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function savedDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const savedViewFilterLabels: Array<[Exclude<keyof SavedViewFilters, "dateRange">, string]> = [
  ["country", "Country"], ["region", "Region"], ["state", "State"], ["cities", "City"],
  ["conferenceType", "Conference Type"], ["sectorThemes", "Industry"],
  ["publicCompanySectors", "Public Company Sector"], ["marketFocus", "Investment Focus"],
  ["marketCap", "Market Cap"], ["issuerParticipation", "Issuer Participation"],
  ["targetAudience", "Audience"], ["companyParticipants", "Company Participants"],
  ["eventFeatures", "Event Features"], ["accessModel", "Access"], ["organizer", "Organizer"],
];

function savedViewCriteria(view: SavedView) {
  const pills: Array<{ key: string; label: string }> = [];
  const dateRanges = { next30: "Next 30 Days", next60: "Next 60 Days", next90: "Next 90 Days" };
  if (view.filters.dateRange !== "all") pills.push({ key: "dateRange", label: dateRanges[view.filters.dateRange] });
  if (view.fromDate || view.toDate) pills.push({ key: "dateWindow", label: `Date: ${view.fromDate ? dateLabel(view.fromDate) : "Start"} – ${view.toDate ? dateLabel(view.toDate) : "Open"}` });
  if (view.searchQuery.trim()) pills.push({ key: "search", label: `Search: ${view.searchQuery.trim()}` });
  for (const [key, label] of savedViewFilterLabels) {
    view.filters[key].forEach((value, index) => {
      if (value.trim()) pills.push({ key: `${key}-${index}`, label: `${label}: ${value.trim()}` });
    });
  }
  if (pills.length > 1) pills.push({ key: "match", label: view.filterMode === "or" ? "Match Any" : "Match All" });
  return pills;
}

function mostCommonScheduledValue(events: DiscoveryEvent[], field: "conferenceType" | "targetAudience" | "industry") {
  const counts = new Map<string, { label: string; count: number }>();
  for (const event of events) {
    const values = new Set((event[field] || "").split(",").map((value) => value.trim()).filter(Boolean));
    for (const label of values) {
      const key = label.toLocaleLowerCase();
      counts.set(key, { label, count: (counts.get(key)?.count || 0) + 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))[0]?.label || "—";
}

type SnapshotIconKind = "schedule" | "lists" | "views" | "bookmark" | "window" | "city" | "category" | "audience" | "sector";

type CalendarStatusResponse = {
  recentActivityDays: number;
  schedule: { state: string; lastSuccessfulRetrieval?: string | null };
  savedFilterSets: { withConfiguredFeeds: number; awaitingFirstRetrieval: number; withRecentActivity: number; withNoRecentActivity: number };
  filteredFeeds: Array<{ savedViewId: string | null; state: string; lastSuccessfulRetrieval: string | null }>;
  listFeeds: Array<{ id: string; listId: string | null; state: string; lastSuccessfulRetrieval: string | null }>;
};
type CalendarStatusState = { phase: "loading" | "ready" | "error"; data?: CalendarStatusResponse };

function ListCalendarSync({ listId, listName, status }: { listId: string; listName: string; status: CalendarStatusState }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const feed = status.data?.listFeeds?.find((item) => item.listId === listId && item.state !== "revoked");
  const label = !feed ? "Sync off" : feed.state === "recent_activity" ? "Recent activity" :
    feed.state === "awaiting_first_retrieval" ? "Awaiting retrieval" : "No recent activity";
  const start = async (provider: "google" | "apple" | "outlook") => {
    setBusy(true);
    setError("");
    try {
      await openListCalendarSubscription(provider, listId);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "List calendar could not be opened.");
    } finally {
      setBusy(false);
    }
  };
  const disable = async () => {
    if (!feed || !window.confirm(`Disable Calendar Sync for ${listName}? Existing subscriptions will stop updating; the list and its events will remain.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/calendar/feeds/${feed.id}`, { method: "DELETE", cache: "no-store" });
      if (!response.ok) throw new Error("List calendar could not be disabled.");
      notifyCalendarStatusChanged();
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "List calendar could not be disabled.");
    } finally {
      setBusy(false);
    }
  };
  return <div className={styles.listCalendarSync}>
    <button type="button" className={styles.listCalendarTrigger} aria-label={`${listName} Calendar Sync: ${status.phase === "ready" ? label : "Status unavailable"}`} aria-expanded={open} onClick={() => { setOpen((value) => !value); setError(""); }}><SnapshotIcon kind="schedule" />{status.phase === "ready" ? label : "Calendar Sync"}</button>
    {open ? <div className={styles.listCalendarMenu} role="group" aria-label={`${listName} Calendar Sync`}>
      <strong>Calendar Sync</strong>
      <span>{feed ? "Choose a provider to subscribe with the existing link." : "Subscribe this list independently of Schedule and other lists."}</span>
      <div className={styles.listCalendarProviders}>{(["google", "apple", "outlook"] as const).map((provider) => <button key={provider} type="button" disabled={busy} onClick={() => void start(provider)}>{provider[0].toUpperCase() + provider.slice(1)}</button>)}</div>
      {feed ? <button className={styles.listCalendarDisable} type="button" disabled={busy} onClick={() => void disable()}>Disable sync</button> : null}
      {error ? <span className={styles.listCalendarError} role="alert">{error}</span> : null}
    </div> : null}
  </div>;
}

function CalendarActivityIndicator({ kind, status }: { kind: "schedule" | "views"; status: CalendarStatusState }) {
  const [open, setOpen] = useState(false);
  const state = status.phase === "ready" ? status.data : undefined;
  const counts = state?.savedFilterSets;
  const scheduleState = state?.schedule.state;
  const latest = kind === "schedule" ? state?.schedule.lastSuccessfulRetrieval : state?.filteredFeeds
    .filter((feed) => feed.savedViewId && feed.state !== "revoked")
    .map((feed) => feed.lastSuccessfulRetrieval).filter((date): date is string => Boolean(date)).sort().at(-1);
  const lastRetrieval = latest ? ` Last successful retrieval: ${new Date(latest).toLocaleString()}.` : "";
  let label = status.phase === "loading" ? "Checking calendar" : "Status unavailable";
  let tone: "red" | "amber" | "green" | "neutral" = "neutral";
  let explanation = status.phase === "loading" ? "Checking your calendar feed activity." : "Calendar activity could not be loaded. Try again by returning to this page.";
  if (state && kind === "schedule") {
    if (scheduleState === "not_configured") { label = "Not configured"; tone = "red"; explanation = "Create a Schedule link in Calendar Sync to begin."; }
    else if (scheduleState === "awaiting_first_retrieval") { label = "Awaiting retrieval"; tone = "amber"; explanation = "The Schedule feed exists, but no successful calendar retrieval has been observed."; }
    else if (scheduleState === "recent_activity") { label = "Calendar active"; tone = "green"; explanation = `A calendar client retrieved the Schedule feed within the last ${state.recentActivityDays} days. This does not confirm that the provider has added every event.`; }
    else if (scheduleState === "no_recent_activity") { label = "No recent activity"; tone = "amber"; explanation = `No successful Schedule feed retrieval was observed in the last ${state.recentActivityDays} days.`; }
    else if (scheduleState === "revoked") { label = "Revoked"; tone = "neutral"; explanation = "This Schedule link no longer delivers events. Create a new link in Calendar Sync."; }
  } else if (state && counts) {
    const { withConfiguredFeeds: configured, awaitingFirstRetrieval: awaiting, withRecentActivity: recent, withNoRecentActivity: stale } = counts;
    if (!configured) { label = "0 synced sets"; tone = "red"; }
    else if (recent) { label = `${recent} active ${recent === 1 ? "set" : "sets"}`; tone = "green"; }
    else if (awaiting) { label = `${awaiting} awaiting retrieval`; tone = "amber"; }
    else { label = "0 recently active"; tone = "amber"; }
    explanation = `${configured} configured ${configured === 1 ? "Filter Set" : "Filter Sets"}; ${recent} with recent retrieval, ${awaiting} awaiting retrieval, ${stale} without recent activity. Create a feed using Calendar Sync. Retrieval does not confirm completed synchronization.`;
  }
  const tooltip = `${explanation}${lastRetrieval} Calendar refresh timing depends on the provider.`;
  return <span className={styles.calendarIndicator} data-tone={tone}>
    <button type="button" className={styles.calendarIndicatorButton} aria-label={`${kind === "schedule" ? "Schedule" : "Saved Filter Sets"} calendar status: ${label}. ${tooltip}`} aria-expanded={open} onClick={() => setOpen(true)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
      <span className={styles.calendarIndicatorDot} aria-hidden="true" /><span className={styles.calendarIndicatorLabel}>{label}</span>
    </button>
    {open ? <span className={styles.calendarIndicatorTooltip} role="tooltip">{tooltip}</span> : null}
  </span>;
}

function SnapshotIcon({ kind }: { kind: SnapshotIconKind }) {
  const common = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (kind === "schedule") return <svg {...common}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18M8 15h3M14 15h2" /></svg>;
  if (kind === "window") return <svg {...common}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18M7 15h10M7 14v2M17 14v2" /></svg>;
  if (kind === "lists") return <svg {...common}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
  if (kind === "views") return <svg {...common}><path d="M5 3h10l4 4v14H5zM15 3v5h4M9 13h6M9 17h4" /></svg>;
  if (kind === "bookmark") return <svg {...common}><path d="M5 3h14v18l-7-4-7 4V3Z" /></svg>;
  if (kind === "city") return <svg {...common}><path d="M12 22s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z" /><circle cx="12" cy="11" r="2.8" /></svg>;
  if (kind === "category") return <svg {...common}><path d="M3 3v18h18M7 15v3M12 10v8M17 6v12" /></svg>;
  if (kind === "audience") return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="10" cy="7" r="3" /></svg>;
  return <svg {...common}><path d="M4 20V9M10 20V4M16 20v-8M22 20v-5M2 20h22" /></svg>;
}

function Section({ id, title, description, icon, tone, count, open, onToggle, children, className, actions, calendarIndicator }: { id: string; title: string; description: string; icon: SnapshotIconKind; tone: "blue" | "teal" | "purple"; count: string; open: boolean; onToggle: () => void; children: React.ReactNode; className?: string; actions?: React.ReactNode; calendarIndicator?: React.ReactNode }) {
  return (
    <section id={id} className={`${styles.section} ${className || ""}`} data-tone={tone}>
      {actions ? <div className={styles.listSectionHeader} data-expanded={open}>
        <button className={styles.listSectionTitle} type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-content`}>
          <span className={styles.sectionIcon}><SnapshotIcon kind={icon} /></span>
          <span className={styles.sectionText}><span className={styles.sectionName}>{title}</span><span className={styles.sectionDescription}>{description}</span></span>
        </button>
        <div className={styles.listSectionActions}>{actions}</div>
        <button className={styles.listSectionCount} type="button" onClick={onToggle} aria-label={`${open ? "Collapse" : "Expand"} ${title}`} aria-expanded={open} aria-controls={`${id}-content`}><span className={styles.sectionCount}>{count}</span><span className={styles.sectionChevron} aria-hidden="true">›</span></button>
      </div> : calendarIndicator ? <div className={styles.sectionHeadWithIndicator} data-expanded={open}>
        <button className={styles.sectionToggleMain} type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-content`}>
          <span className={styles.sectionIcon}><SnapshotIcon kind={icon} /></span>
          <span className={styles.sectionText}><span className={styles.sectionName}>{title}</span><span className={styles.sectionDescription}>{description}</span></span>
        </button>
        {calendarIndicator}
        <button className={styles.sectionToggleCount} type="button" onClick={onToggle} aria-label={`${open ? "Collapse" : "Expand"} ${title}`} aria-expanded={open} aria-controls={`${id}-content`}><span className={styles.sectionCount}>{count}</span><span className={styles.sectionChevron} aria-hidden="true">›</span></button>
      </div> : <button className={styles.sectionHead} type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-content`}>
        <span className={styles.sectionIcon}><SnapshotIcon kind={icon} /></span>
        <span className={styles.sectionText}><span className={styles.sectionName}>{title}</span><span className={styles.sectionDescription}>{description}</span></span>
        <span className={styles.sectionCount}>{count}</span>
        <span className={styles.sectionChevron} aria-hidden="true">›</span>
      </button>}
      {open ? <div id={`${id}-content`} className={styles.sectionBody}>{children}</div> : null}
    </section>
  );
}

export default function MyViewClient({ fullName, company }: { fullName: string; company?: string }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { eventIds, entries, status: scheduleStatus, error: scheduleError, busy: scheduleBusy, readRevision, refreshSchedule, addToSchedule, removeFromSchedule, setParticipation } = useEventSchedule();
  const { lists, status: listsStatus, error: listsError, busy: listsBusy, refreshLists, createList, renameList, deleteList, addEventsToList, removeEventsFromList } = useMyLists();
  const { views, status: viewsStatus, error: viewsError, busy: viewsBusy, refreshSavedViews, renameSavedView, deleteSavedView } = useSavedViews();
  const [scheduleOpen, setScheduleOpen] = useState(true);
  const [listsOpen, setListsOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [details, setDetails] = useState<Map<string, DiscoveryEvent>>(new Map());
  const detailsRef = useRef(details);
  const hydratedRevision = useRef(0);
  const hydratedRetry = useRef(0);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>("idle");
  const [detailError, setDetailError] = useState("");
  const [detailRetry, setDetailRetry] = useState(0);
  const [railSectionsOpen, setRailSectionsOpen] = useState(closedSections);
  const [railOptions, setRailOptions] = useState<PlatformFilterOptions>(emptyOptions);
  const [quickFeedCounts, setQuickFeedCounts] = useState(emptyQuickFeeds);
  const [railLoading, setRailLoading] = useState(true);
  const [scheduleRailOpen, setScheduleRailOpen] = useState(false);
  const [listsRailOpen, setListsRailOpen] = useState(false);
  const [viewsRailOpen, setViewsRailOpen] = useState(false);
  const [railActionMessage, setRailActionMessage] = useState("");
  const [calendarStatus, setCalendarStatus] = useState<CalendarStatusState>({ phase: "loading" });
  const [calendarStatusRefresh, setCalendarStatusRefresh] = useState(0);
  const lastCalendarStatusRequest = useRef(0);
  const calendarSignedOut = useRef(false);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("all");
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<Set<string>>(new Set());
  const [selectedListIds, setSelectedListIds] = useState<Set<string>>(new Set());
  const [selectedManagementListIds, setSelectedManagementListIds] = useState<Set<string>>(new Set());
  const [listRenameError, setListRenameError] = useState("");
  const [viewActionError, setViewActionError] = useState("");
  const [bulkListsBusy, setBulkListsBusy] = useState(false);
  const handledListTarget = useRef<string | null>(null);
  const selectionOwner = useRef<string | null>(null);
  const [scheduleDisplay, setScheduleDisplay] = useState<"compact" | "detailed">("compact");
  const [expandedScheduleIds, setExpandedScheduleIds] = useState<Set<string>>(new Set());
  const [expandedListIds, setExpandedListIds] = useState<Set<string>>(new Set());
  const [listDisplays, setListDisplays] = useState<Record<string, "compact" | "detailed">>({});
  const [expandedListCardKeys, setExpandedListCardKeys] = useState<Set<string>>(new Set());
  const [listDetails, setListDetails] = useState<Map<string, DiscoveryEvent>>(new Map());
  const [listMarketContext, setListMarketContext] = useState<Record<string, DiscoveryCardMarketContext>>({});
  const [listDetailStatus, setListDetailStatus] = useState<DetailStatus>("idle");
  const [listHydrationRequested, setListHydrationRequested] = useState(false);
  const listHydrationEpoch = useRef(0);
  const [hoveredListCardId, setHoveredListCardId] = useState<string | null>(null);
  const firstListCardRef = useRef<HTMLElement | null>(null);
  const [planningTarget, setPlanningTarget] = useState<{ eventId: string; section: PlanningSection } | null>(null);
  const [promoting, setPromoting] = useState<{ listId: string; eventId: string } | null>(null);
  const [participationDraft, setParticipationDraft] = useState<ScheduleParticipation>(blankParticipation);
  const [participationError, setParticipationError] = useState("");
  const pendingPlanning = useRef(new Map<string, ScheduleParticipation>());
  const [actionBusy, setActionBusy] = useState(false);
  const eventIdsKey = eventIds.join("\0");
  const allListEventIds = useMemo(() => uniqueTrackedEventIds(lists), [lists]);
  const allListEventIdsKey = allListEventIds.join("\0");
  const selectedEventIds = new Set([...selectedScheduleIds, ...selectedListIds]);
  useFeedbackSelection([...selectedEventIds], id => details.get(id) ?? listDetails.get(id));

  useEffect(() => { detailsRef.current = details; }, [details]);

  useEffect(() => {
    const controller = new AbortController();
    lastCalendarStatusRequest.current = Date.now();
    fetch("/api/calendar/status", { cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Calendar status unavailable");
        return response.json() as Promise<CalendarStatusResponse>;
      })
      .then((data) => setCalendarStatus({ phase: "ready", data }))
      .catch(() => { if (!controller.signal.aborted) setCalendarStatus({ phase: "error" }); });
    return () => controller.abort();
  }, [calendarStatusRefresh]);

  useEffect(() => {
    const refresh = () => setCalendarStatusRefresh((value) => value + 1);
    const refreshIfStale = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCalendarStatusRequest.current >= 60_000) refresh();
    };
    window.addEventListener(CALENDAR_STATUS_CHANGED_EVENT, refresh);
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", refreshIfStale);
    return () => {
      window.removeEventListener(CALENDAR_STATUS_CHANGED_EVENT, refresh);
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", refreshIfStale);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/events?limit=1", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load filter options.");
        return response.json() as Promise<DiscoveryPage>;
      })
      .then((page) => {
        setRailOptions(page.filterOptions);
        setQuickFeedCounts(page.aggregates.quickFeeds);
      })
      .catch(() => {})
      .finally(() => setRailLoading(false));
    return () => controller.abort();
  }, []);

  const openDiscovery = (params?: URLSearchParams) => {
    window.location.assign(`/discovery${params?.size ? `?${params}` : ""}`);
  };

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const nextOwner = session?.user.id || null;
      if (event === "SIGNED_OUT") {
        calendarSignedOut.current = true;
        setCalendarStatus({ phase: "error" });
        setCalendarStatusRefresh((value) => value + 1);
      }
      if (event === "SIGNED_IN" && (calendarSignedOut.current || (selectionOwner.current && nextOwner !== selectionOwner.current))) {
        setCalendarStatus({ phase: "loading" });
        setCalendarStatusRefresh((value) => value + 1);
      }
      if (event === "SIGNED_IN") calendarSignedOut.current = false;
      if (event === "SIGNED_OUT" || (selectionOwner.current && nextOwner !== selectionOwner.current)) {
        setSelectedScheduleIds(new Set());
        setSelectedListIds(new Set());
        setSelectedManagementListIds(new Set());
        setExpandedListIds(new Set());
        setExpandedListCardKeys(new Set());
        listHydrationEpoch.current += 1;
        setListDetails(new Map());
        setListMarketContext({});
        setListDetailStatus("idle");
        setListHydrationRequested(false);
        detailsRef.current = new Map();
        setDetails(new Map());
        setDetailStatus("idle");
      }
      selectionOwner.current = nextOwner;
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (listsStatus !== "ready") return;
    const currentIds = new Set(lists.map((list) => list.id));
    setSelectedManagementListIds((previous) => {
      const next = new Set([...previous].filter((id) => currentIds.has(id)));
      return next.size === previous.size ? previous : next;
    });
    const target = new URLSearchParams(window.location.search).get("list");
    if (target && currentIds.has(target) && handledListTarget.current !== target) {
      handledListTarget.current = target;
      setListsOpen(true);
      setExpandedListIds((previous) => new Set(previous).add(target));
      setListHydrationRequested(true);
      window.requestAnimationFrame(() => document.getElementById(`my-list-${target}`)?.scrollIntoView({ block: "nearest" }));
    }
  }, [lists, listsStatus]);

  const viewList = (id: string) => {
    setListsOpen(true);
    setExpandedListIds((previous) => new Set(previous).add(id));
    setListHydrationRequested(true);
    window.requestAnimationFrame(() => document.getElementById(`my-list-${id}`)?.scrollIntoView({ block: "nearest" }));
  };

  const shareLists = async (listIds: string[]) => {
    const ids = [...new Set(lists.filter((list) => listIds.includes(list.id)).flatMap((list) => list.eventIds))];
    if (!ids.length) { setRailActionMessage("These lists have no events to share."); return; }
    if (ids.length > 20) { setRailActionMessage("Sharing the first 20 unique conferences across these lists."); }
    const found = new Map([...details, ...listDetails]);
    try {
      const missing = ids.filter((id) => !found.has(id));
      for (let offset = 0; offset < missing.length; offset += 25) {
        const params = new URLSearchParams({ scheduleDetails: "1" });
        missing.slice(offset, offset + 25).forEach((id) => params.append("eventId", id));
        const response = await fetch(`/api/events?${params}`, { cache: "no-store" });
        if (!response.ok) throw new Error();
        const page = await response.json() as EventPage;
        page.events.forEach((event) => found.set(event.id, event));
      }
      if (ids.some((id) => !found.has(id))) throw new Error();
      const mailto = buildSelectedEventsMailto(ids.map((id) => found.get(id)!), (event) => event.website || event.sourcePage || `${window.location.origin}/discovery?eventId=${encodeURIComponent(event.id)}`);
      if (mailto) window.location.href = mailto;
    } catch {
      setRailActionMessage("Could not load all conference details for sharing. Your lists are unchanged.");
    }
  };

  const deleteSelectedLists = async () => {
    const ids = [...selectedManagementListIds];
    if (!ids.length || !window.confirm(`Delete ${ids.length} selected list${ids.length === 1 ? "" : "s"}? Conference records, Schedule, and other lists will remain unchanged.`)) return;
    setBulkListsBusy(true);
    setRailActionMessage("");
    try {
      for (const id of ids) {
        if (!await deleteList(id)) return;
      }
      setSelectedManagementListIds(new Set());
      setRailActionMessage(`${ids.length} list${ids.length === 1 ? "" : "s"} deleted.`);
    } catch (error) {
      setRailActionMessage(error instanceof Error ? error.message : "Could not delete the selected lists.");
    } finally {
      setBulkListsBusy(false);
    }
  };

  const shareScheduleSelection = () => {
    const selected = [...selectedEventIds].flatMap((id) => details.get(id) || listDetails.get(id) ? [details.get(id) || listDetails.get(id)!] : []);
    if (selected.length !== selectedEventIds.size) {
      setRailActionMessage("Selected event details are still loading or unavailable to share.");
      return;
    }
    const mailto = buildSelectedEventsMailto(selected, (event) => event.website || event.sourcePage || `${window.location.origin}/discovery?eventId=${encodeURIComponent(event.id)}`);
    if (!mailto) {
      setRailActionMessage("Selected event details are unavailable to share.");
      return;
    }
    window.location.href = mailto;
    setSelectedScheduleIds(new Set());
    setSelectedListIds(new Set());
  };

  const openCalendarFeed = (platform: "Google" | "Apple" | "Outlook") => {
    void openCalendarSubscription(platform === "Google" ? "google" : platform === "Outlook" ? "outlook" : "apple", new URLSearchParams());
  };

  useEffect(() => {
    if (scheduleStatus === "anonymous" || (scheduleStatus === "ready" && !eventIdsKey)) {
      detailsRef.current = new Map();
      setDetails(new Map());
      setDetailStatus("idle");
      return;
    }
    if (scheduleStatus !== "ready") return;
    const ids = eventIdsKey.split("\0");
    const currentIds = new Set(ids);
    const retained = new Map([...detailsRef.current].filter(([id]) => currentIds.has(id)));
    if (retained.size !== detailsRef.current.size) {
      detailsRef.current = retained;
      setDetails(retained);
    }
    const refreshAll = readRevision !== hydratedRevision.current || detailRetry !== hydratedRetry.current;
    hydratedRevision.current = readRevision;
    hydratedRetry.current = detailRetry;
    const idsToFetch = refreshAll ? ids : ids.filter((id) => !retained.has(id));
    if (!idsToFetch.length) {
      setDetailStatus("ready");
      return;
    }
    const controller = new AbortController();
    setDetailStatus("loading");
    setDetailError("");

    async function hydrate() {
      try {
        const found = new Map<string, DiscoveryEvent>();
        for (let offset = 0; offset < idsToFetch.length; offset += 25) {
          const params = new URLSearchParams({ scheduleDetails: "1" });
          idsToFetch.slice(offset, offset + 25).forEach((id) => params.append("eventId", id));
          const response = await fetch(`/api/events?${params}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error("Could not load scheduled conference details.");
          const page = await response.json() as EventPage;
          page.events.forEach((event) => found.set(event.id, event));
        }
        if (!controller.signal.aborted) {
          const next = new Map([...retained, ...found]);
          detailsRef.current = next;
          setDetails(next);
          setDetailStatus("ready");
        }
      } catch {
        if (!controller.signal.aborted) {
          setDetailStatus("error");
          setDetailError("Could not load conference details. Your saved schedule is unchanged.");
        }
      }
    }
    void hydrate();
    return () => controller.abort();
  }, [scheduleStatus, eventIdsKey, readRevision, detailRetry]);

  useEffect(() => {
    if (listsStatus !== "ready" || !listHydrationRequested) return;
    const retainedIds = new Set(allListEventIds);
    const retained = new Map([...listDetails].filter(([id]) => retainedIds.has(id)));
    if (retained.size !== listDetails.size) {
      setListDetails(retained);
      setListMarketContext((previous) => Object.fromEntries(Object.entries(previous).filter(([id]) => retainedIds.has(id))));
    }
    const idsToFetch = allListEventIds.filter((id) => !retained.has(id) || !listMarketContext[id]);
    if (!idsToFetch.length) {
      setListDetailStatus("ready");
      return;
    }
    const controller = new AbortController();
    const epoch = listHydrationEpoch.current;
    setListDetailStatus("loading");
    async function hydrateList(ids: string[]) {
      try {
        const found = new Map<string, DiscoveryEvent>();
        const context: Record<string, DiscoveryCardMarketContext> = {};
        for (let offset = 0; offset < ids.length; offset += 100) {
          const params = new URLSearchParams({ listCards: "1" });
          ids.slice(offset, offset + 100).forEach((id) => params.append("eventId", id));
          const response = await fetch(`/api/events?${params}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error("Could not load tracked events.");
          const page = await response.json() as ListCardsResponse;
          page.events.forEach((event) => found.set(event.id, event));
          Object.assign(context, page.marketContext);
        }
        if (!controller.signal.aborted && epoch === listHydrationEpoch.current) {
          setListDetails((previous) => new Map([...previous, ...found]));
          setListMarketContext((previous) => ({ ...previous, ...context }));
          setListDetailStatus("ready");
        }
      } catch {
        if (!controller.signal.aborted && epoch === listHydrationEpoch.current) setListDetailStatus("error");
      }
    }
    void hydrateList(idsToFetch);
    return () => controller.abort();
  }, [listsStatus, listHydrationRequested, allListEventIdsKey]);

  const toggleListSelection = (id: string) => {
    if (selectedEventIds.has(id)) {
      setSelectedScheduleIds((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      setSelectedListIds((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
    } else {
      setSelectedListIds((previous) => new Set(previous).add(id));
    }
  };

  const openListResearch = (params: URLSearchParams) => {
    window.open(`/discovery?${params}`, "_blank", "noopener,noreferrer");
  };
  const openListRange = (from: string, to: string, city?: string, theme?: string) => {
    const params = new URLSearchParams({ fromDate: from, toDate: to });
    if (city) params.append("city", city);
    if (theme) params.append("industry", theme);
    openListResearch(params);
  };
  const openListClassification = (key: Exclude<keyof SavedViewFilters, "dateRange">, value: string) => {
    const queryKey = key === "sectorThemes" ? "industry" : key === "marketFocus" ? "investmentFocus" : key;
    const params = new URLSearchParams();
    params.append(queryKey, value);
    openListResearch(params);
  };

  const detailRows = useMemo(() => eventIds.map((id) => ({ id, event: details.get(id) })), [eventIds, details]);
  const scheduleEntriesById = useMemo(() => new Map(entries.map((entry) => [entry.eventId, entry])), [entries]);
  useEffect(() => {
    if (scheduleStatus !== "ready") pendingPlanning.current.clear();
  }, [scheduleStatus]);
  const orderedScheduleRows = useMemo(() => [...detailRows].sort((a, b) =>
    (a.event?.startDate || "9999-12-31").localeCompare(b.event?.startDate || "9999-12-31") ||
    (a.event?.title || a.id).localeCompare(b.event?.title || b.id)
  ), [detailRows]);
  const filteredScheduleRows = useMemo(() => orderedScheduleRows.filter(({ id }) =>
    scheduleFilters.find((filter) => filter.key === scheduleFilter)?.matches(scheduleEntriesById.get(id) || blankParticipation)
  ), [orderedScheduleRows, scheduleEntriesById, scheduleFilter]);
  const hydratedScheduleEvents = useMemo(() => orderedScheduleRows.flatMap(({ event }) => event ? [event] : []), [orderedScheduleRows]);
  const overlapsById = useMemo(() => new Map(hydratedScheduleEvents.map((event) =>
    [event.id, overlappingScheduleEvents(event, hydratedScheduleEvents)]
  )), [hydratedScheduleEvents]);

  useEffect(() => {
    if (!eventIds.length) {
      setExpandedScheduleIds(new Set());
    }
  }, [eventIds.length]);

  useEffect(() => {
    if (!planningTarget) return;
    document.getElementById(`schedule-${planningTarget.section}-${planningTarget.eventId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setPlanningTarget(null);
  }, [planningTarget, expandedScheduleIds]);

  const openPlanningPanel = (eventId: string, section: PlanningSection) => {
    setExpandedScheduleIds((previous) => new Set(previous).add(eventId));
    setPlanningTarget({ eventId, section });
  };
  const beginPromotion = (listId: string, eventId: string) => {
    setParticipationDraft(blankParticipation);
    setParticipationError("");
    setPromoting({ listId, eventId });
  };
  const saveParticipation = async () => {
    setActionBusy(true);
    setParticipationError("");
    try {
      if (promoting) {
        const { listId, eventId } = promoting;
        const result = await promoteTrackedEvent(eventId, listId,
          (ids) => addToSchedule(ids, participationDraft), removeEventsFromList);
        setPromoting(null);
        if (result === "added-but-tracked") {
          setParticipationError("Added to Schedule, but could not remove it from this list. Use Remove from list to retry.");
        }
      }
    } catch {
      setParticipationError("Could not add to Schedule. The event remains in your list. Try again.");
    } finally { setActionBusy(false); }
  };
  const togglePlanning = (eventId: string, change: (current: ScheduleParticipation) => ScheduleParticipation) => {
    const current = pendingPlanning.current.get(eventId) || scheduleEntriesById.get(eventId) || blankParticipation;
    const next = change(current);
    pendingPlanning.current.set(eventId, next);
    setParticipationError("");
    void setParticipation(eventId, next).then((saved) => {
      if (pendingPlanning.current.get(eventId) !== next) return;
      pendingPlanning.current.delete(eventId);
      if (!saved) setParticipationError("Could not save your plan. Try again.");
    }).catch(() => {
      if (pendingPlanning.current.get(eventId) !== next) return;
      pendingPlanning.current.delete(eventId);
      setParticipationError("Could not save your plan. Your previous selections were restored. Try again.");
    });
  };
  const removeTrackedScheduled = async (listId: string, eventId: string) => {
    setActionBusy(true);
    setParticipationError("");
    try { await removeEventsFromList(listId, [eventId]); }
    catch { setParticipationError("Could not remove this event from the list. It remains in Schedule."); }
    finally { setActionBusy(false); }
  };
  const { topCity, topCategory, topAudience, topSector } = useMemo(() => {
    const scheduledEvents = detailRows.flatMap(({ event }) => event ? [event] : []);
    const cityCounts = new Map<string, { label: string; count: number }>();
    for (const event of scheduledEvents) {
      const city = event.city.trim();
      if (!city) continue;
      const area = (event.state || event.country).trim();
      const label = area ? `${city}, ${area}` : city;
      const key = label.toLocaleLowerCase();
      cityCounts.set(key, { label, count: (cityCounts.get(key)?.count || 0) + 1 });
    }
    const topCity = [...cityCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))[0]?.label || "—";
    return {
      topCity,
      topCategory: mostCommonScheduledValue(scheduledEvents, "conferenceType"),
      topAudience: mostCommonScheduledValue(scheduledEvents, "targetAudience"),
      topSector: mostCommonScheduledValue(scheduledEvents, "industry"),
    };
  }, [detailRows]);
  const countLabel = (status: string, count: number, noun: string) => status === "loading" ? "Loading..." : status === "error" ? "Unavailable" : `${count} ${noun}`;
  const signedOut = [scheduleStatus, listsStatus, viewsStatus].includes("anonymous");
  const derivedStatsReady = scheduleStatus === "ready" && (!eventIds.length || detailStatus === "ready");
  const derivedStatsLoading = scheduleStatus === "loading" || (scheduleStatus === "ready" && eventIds.length > 0 && (detailStatus === "idle" || detailStatus === "loading"));
  const derivedValue = (value: string) => derivedStatsReady ? value : derivedStatsLoading ? "…" : "—";
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setNow(new Date()), midnight.getTime() - Date.now());
    return () => window.clearTimeout(timer);
  }, [now]);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const { upcoming, windowCount } = useMemo(() => {
    const loading = { upcoming: "Loading your schedule...", windowCount: "…" };
    const unavailable = { upcoming: "Conference details unavailable.", windowCount: "—" };
    if (scheduleStatus === "loading") return loading;
    if (scheduleStatus !== "ready" || scheduleError) return { upcoming: "Schedule information unavailable.", windowCount: "—" };
    if (!detailRows.length) return { upcoming: "No upcoming events scheduled.", windowCount: "0" };
    if (detailStatus === "error") return unavailable;
    // Only Schedule IDs qualify. A newly added list card may already have approved details.
    const events = detailRows.map(({ id, event }) => event ?? listDetails.get(id)).filter((event): event is DiscoveryEvent => !!event);
    const incomplete = events.length < detailRows.length;
    if (incomplete && detailStatus !== "ready") return loading;
    const next = nextScheduledEvent(events, today);
    const count = incomplete ? null : scheduledStartsIn30Days(events, today);
    if (!next && count === null) return unavailable;
    return {
      upcoming: next ? { id: next.id, title: next.title, date: scheduledEventRange(next) } : "No upcoming events scheduled.",
      windowCount: count === null ? "—" : String(count),
    };
  }, [scheduleStatus, scheduleError, detailStatus, detailRows, listDetails, today]);
  const activityStats: { label: string; value: string; icon: SnapshotIconKind; accent: string }[] = [
    { label: "Scheduled Events", value: scheduleStatus === "ready" ? String(eventIds.length) : scheduleStatus === "loading" ? "…" : "—", icon: "schedule", accent: "#38bdf8" },
    { label: "Lists", value: listsStatus === "ready" ? String(lists.length) : listsStatus === "loading" ? "…" : "—", icon: "lists", accent: "#2dd4bf" },
    { label: "Saved Filter Sets", value: viewsStatus === "ready" ? String(views.length) : viewsStatus === "loading" ? "…" : "—", icon: "views", accent: "#a78bfa" },
    { label: "30-Day Window", value: windowCount, icon: "window", accent: "#fbbf24" },
  ];
  const profileStats: { label: string; value: string; icon: SnapshotIconKind; accent: string }[] = [
    { label: "Top City", value: derivedValue(topCity), icon: "city", accent: "#60a5fa" },
    { label: "Top Category", value: derivedValue(topCategory), icon: "category", accent: "#c084fc" },
    { label: "Top Audience", value: derivedValue(topAudience), icon: "audience", accent: "#5eead4" },
    { label: "Top Sector", value: derivedValue(topSector), icon: "sector", accent: "#fb7185" },
  ];

  return (
    <div className={`workspace-shell ${styles.layout}`}>
      <aside className="ccc-scroll-rail ccc-scroll-rail-left" style={{ position: "relative", alignSelf: "stretch", display: "grid", gap: "8px", minWidth: 0, minHeight: 0, width: "100%", maxWidth: "280px", height: "calc(100vh - 126px)", maxHeight: "calc(100vh - 126px)", overflow: "hidden", paddingRight: "2px" }}>
        <div style={{ height: "100%", maxHeight: "100%", overflowY: "auto", overflowX: "hidden", overscrollBehaviorY: "contain", WebkitOverflowScrolling: "touch", paddingRight: "4px", paddingBottom: "6px" }}>
          <SharedFilterRail
            filters={emptyFilters}
            clearDisabled
            filterOptions={railOptions}
            openSections={railSectionsOpen}
            onToggleSection={(section) => setRailSectionsOpen((previous) => ({ ...previous, [section]: !previous[section] }))}
            onDateRangeChange={(dateRange) => {
              if (dateRange === "all") return openDiscovery();
              const from = new Date();
              const to = new Date(from);
              to.setDate(to.getDate() + Number(dateRange.slice(4)));
              openDiscovery(new URLSearchParams({ fromDate: from.toISOString().slice(0, 10), toDate: to.toISOString().slice(0, 10) }));
            }}
            onToggleFilter={(key, value) => {
              const param = discoveryFilterParams[key];
              if (param) openDiscovery(new URLSearchParams({ [param]: value }));
            }}
            onClear={() => {}}
            filterMatchingControl={<FilterMatchingControl value="and" onChange={(mode) => openDiscovery(new URLSearchParams({ filterMode: mode }))} minimal />}
            quickFeeds={[
              { key: "investor", title: "Investor Conferences", color: "#3b82f6", icon: "investor", count: quickFeedCounts.investorConferences, onClick: () => {
                const type = railOptions.conferenceTypes.find((value) => value.toLowerCase().includes("investor"));
                openDiscovery(type ? new URLSearchParams({ conferenceType: type }) : undefined);
              } },
              { key: "healthcare", title: "Healthcare", color: "#14b8a6", icon: "health", count: quickFeedCounts.healthcareConferences, onClick: () => {
                const industry = railOptions.themes.find((value) => value.toLowerCase().includes("health"));
                openDiscovery(industry ? new URLSearchParams({ industry }) : undefined);
              } },
              { key: "private", title: "Private Markets", color: "#7c3aed", icon: "private", count: quickFeedCounts.privateMarkets, onClick: () => {
                const focus = railOptions.marketFocuses.find((value) => value.toLowerCase().includes("private"));
                openDiscovery(focus ? new URLSearchParams({ investmentFocus: focus }) : undefined);
              } },
              { key: "canada", title: "Canada Events", color: "#dc2626", icon: "canada", count: quickFeedCounts.canadaEvents, onClick: () => openDiscovery(new URLSearchParams({ country: "Canada" })) },
              { key: "next30", title: "Next 30 Days", color: "#2563eb", icon: "next30", count: quickFeedCounts.upcoming30, onClick: () => {
                const from = new Date();
                const to = new Date(from);
                to.setDate(to.getDate() + 30);
                openDiscovery(new URLSearchParams({ fromDate: from.toISOString().slice(0, 10), toDate: to.toISOString().slice(0, 10) }));
              } },
              { key: "hotweeks", title: "Hot Weeks", color: "#f97316", icon: "next60", count: quickFeedCounts.hotWeeks, onClick: () => window.location.assign("/market-view") },
            ]}
            isLoading={railLoading}
          />
        </div>
      </aside>

      <section className={`center-workspace ccc-scroll-center ${styles.workspace}`}>
        <header className={styles.hero}>
          <div className={styles.heroCopy}>
            <div className={styles.eyebrow}>Personal Conference Workspace</div>
            <h1 className={styles.heading}>{fullName || "Your Workspace"}</h1>
            {company && <p className={styles.company}>{company}</p>}
            <div className={styles.nextEvent} aria-live="polite" aria-atomic="true">
              <SnapshotIcon kind="schedule" />
              <span>
                {typeof upcoming === "string" ? upcoming : (
                  <>
                    Next scheduled event:{" "}
                    <Link href={`/discovery?schedule=1&eventId=${encodeURIComponent(upcoming.id)}`} prefetch={false}
                      onClick={() => trackWebsiteActivity("conference_details_open", { eventId: upcoming.id })}>
                      {upcoming.title}
                    </Link>
                    &nbsp;· <span className={styles.eventRange}>{upcoming.date}</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </header>
        <div className={styles.snapshot} aria-label="Personal Schedule Snapshot">
          {[activityStats, profileStats].map((row, index) => (
            <div className={`${styles.snapshotRow} ${index === 0 ? styles.snapshotRowCompact : styles.snapshotRowProfile}`} key={index}>
              {row.map(({ label, value, icon, accent }) => (
                <div className={styles.snapshotItem} key={label}>
                  <span className={styles.snapshotIcon} style={{ color: accent }}><SnapshotIcon kind={icon} /></span>
                  <span className={styles.snapshotLabel}>{label}</span>
                  <strong className={index === 0 ? `${styles.snapshotValue} ${styles.snapshotValueNumeric}` : styles.snapshotValue} title={value}>{value}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
        {signedOut ? <div className={styles.state}>Your session has ended. <Link href="/account/sign-in?next=%2Fmy-view">Sign in</Link> to reopen Workspace.</div> : null}

        <Section id="my-schedule" className={styles.scheduleSection} title="Schedule" description="Manage planned conference attendance and participation." icon="schedule" tone="blue" count={countLabel(scheduleStatus, eventIds.length, eventIds.length === 1 ? "event" : "events")} open={scheduleOpen} onToggle={() => setScheduleOpen((value) => !value)} calendarIndicator={<CalendarActivityIndicator kind="schedule" status={calendarStatus} />}>
          {scheduleStatus === "ready" && eventIds.length ? <div className={styles.scheduleToolbar}>
            <div className={styles.toolbarTop}>
              <div className={styles.displayMode} role="group" aria-label="Schedule display">
                <button type="button" aria-pressed={scheduleDisplay === "compact"} onClick={() => setScheduleDisplay("compact")}><ToolbarIcon kind="table" />Compact</button>
                <button type="button" aria-pressed={scheduleDisplay === "detailed"} onClick={() => setScheduleDisplay("detailed")}><ToolbarIcon kind="list" />Detailed</button>
              </div>
              <div className={styles.expandUtilities}>
                <button type="button" onClick={() => setExpandedScheduleIds(new Set(filteredScheduleRows.map(({ id }) => id)))}><ToolbarIcon kind="expand" />Expand All</button>
                <button type="button" onClick={() => setExpandedScheduleIds(new Set())}><ToolbarIcon kind="collapse" />Collapse All</button>
              </div>
            </div>
            <div className={styles.scheduleFilters} aria-label="Filter Schedule">
              {scheduleFilters.map((filter) => {
                const count = entries.filter(filter.matches).length;
                const mark = participationMarks.find(({ key }) => key === filter.markKey);
                return <button key={filter.key} type="button" className={scheduleFilter === filter.key ? styles.activeFilter : undefined} data-tone={mark?.tone} aria-pressed={scheduleFilter === filter.key} onClick={() => setScheduleFilter(filter.key)}>
                  <span className={styles.filterIcon}>{mark ? <PlanningGlyph icon={mark.icon} /> : <ToolbarIcon kind="all" />}</span>
                  <span className={styles.filterLabel}>{filter.label}</span><span className={`${styles.filterCount} ${count ? "" : styles.zeroCount}`}>{count}</span>
                </button>;
              })}
            </div>
          </div> : null}
          {scheduleStatus === "loading" ? <div className={styles.state}>Loading your schedule...</div> :
            scheduleStatus === "error" ? <div className={styles.state}>{scheduleError}<button className={styles.retry} type="button" onClick={() => void refreshSchedule()}>Retry</button></div> :
            scheduleStatus === "ready" && !eventIds.length ? <div className={styles.state}>No scheduled conferences yet. <Link href="/discovery">Explore Discovery</Link> to add one.</div> :
            scheduleStatus === "ready" && detailStatus === "loading" && !details.size ? <div className={styles.state}>Loading conference details...</div> :
            scheduleStatus === "ready" && detailStatus === "error" && !details.size ? <div className={styles.state}>{detailError}<button className={styles.retry} type="button" onClick={() => setDetailRetry((value) => value + 1)}>Retry</button></div> :
            scheduleStatus === "ready" && !filteredScheduleRows.length ? <div className={styles.state}>No scheduled conferences match this filter.</div> :
            scheduleStatus === "ready" ? <div className={styles.compactScheduleGrid}>
              <div className={`${styles.scheduleColumnHead} ${styles.compactColumnHead}`} aria-hidden="true">
                <span></span><span>Date</span><span>Event</span><span>Location</span><span>Participation</span><span>Looking to Meet</span><span></span>
              </div>
              <div className={styles.scheduleMonth}>
              {filteredScheduleRows.map(({ id, event }) => {
                const entry = scheduleEntriesById.get(id);
                const expanded = expandedScheduleIds.has(id);
                const overlaps = overlapsById.get(id) || [];
                const intelligence = event ? scheduleIntelligenceDetails(event) : null;
                const timeline = event && overlaps.length ? scheduleOverlapTimeline(event, overlaps) : null;
                const dateParts = scheduleDateLabel(event?.startDate || "", event?.endDate || "").split(" · ");
                const participation = selectedParticipationMarks(entry);
                const audiences = selectedAudienceMarks(entry);
                const selectionControl = <input className={styles.scheduleSelect} type="checkbox" aria-label={`Select ${event?.title || "scheduled event"}`} checked={selectedScheduleIds.has(id)} onChange={() => setSelectedScheduleIds((previous) => {
                  const next = new Set(previous);
                  if (next.has(id)) next.delete(id); else next.add(id);
                  return next;
                })} />;
                const officialUrl = event ? officialEventUrl(event.website) : "";
                return <div className={`${styles.scheduleItem} ${styles.compactItem} ${scheduleDisplay === "detailed" ? styles.detailedItem : ""}`} data-selected={selectedScheduleIds.has(id)} key={id}>
                  <div className={styles.scheduleSummary}>
                    <div className={styles.compactSelectCell}>{selectionControl}</div>
                    <div className={styles.scheduleDateCell}>
                      <span>{dateParts[0]}</span>{dateParts[1] ? <strong>{dateParts[1]}</strong> : null}
                    </div>
                    <div className={styles.scheduleIdentity}>
                      <div className={styles.rowTitle}>{event?.title || "Conference details unavailable"}</div>
                      <div className={styles.rowMeta}>{event ? event.organizer : "This saved event is not in the current approved event index. It remains in your schedule."}</div>
                      {scheduleDisplay === "detailed" && event ? <div className={styles.detailedMeta}>
                        {(event.primaryCategory || event.conferenceType) ? <span>{event.primaryCategory || event.conferenceType}</span> : null}
                        {(event.venue || event.format) ? <span>{[event.venue, event.format].filter(Boolean).join(" · ")}</span> : null}
                        {overlaps.length ? <span className={styles.detailedOverlap}>{overlaps.length} overlapping scheduled {overlaps.length === 1 ? "event" : "events"}</span> : null}
                      </div> : null}
                    </div>
                    <div className={styles.scheduleLocation} data-label="Location">{event ? [event.city, event.state || event.country].filter(Boolean).join(", ") || "—" : "—"}</div>
                    <button className={styles.planningCell} type="button" data-label="Participation" aria-label={`Edit participation for ${event?.title || "scheduled event"}`} aria-expanded={expanded} aria-controls={`schedule-detail-${id}`} onClick={() => openPlanningPanel(id, "attendance")}>
                      {participation.length ? (scheduleDisplay === "compact" ? <span className={styles.compactPlanningMarks}>{participation.map(({ key, label, icon, tone }) => <PlanningMark key={key} label={label} icon={icon} tone={tone} />)}</span> : <span className={styles.detailedPlanningMarks}>{participation.map(({ key, label, icon, tone }) => <span className={styles.detailedPlanningRow} key={key}><PlanningMark label={label} icon={icon} tone={tone} /><span>{label}</span></span>)}</span>) : <span className={styles.addPlanning}>+ Add</span>}
                    </button>
                    <button className={styles.planningCell} type="button" data-label="Looking to Meet" aria-label={`Edit target audience for ${event?.title || "scheduled event"}`} aria-expanded={expanded} aria-controls={`schedule-detail-${id}`} onClick={() => openPlanningPanel(id, "audience")}>
                      {audiences.length ? (scheduleDisplay === "compact" ? <span className={styles.compactPlanningMarks}>{audiences.map(({ value, label, abbreviation, tone }) => <PlanningMark key={value} label={label} abbreviation={abbreviation} tone={tone} />)}</span> : <span className={styles.detailedPlanningMarks}>{audiences.map(({ value, label, abbreviation, tone }) => <span className={styles.detailedPlanningRow} key={value}><PlanningMark label={label} abbreviation={abbreviation} tone={tone} /><span>{label}</span></span>)}</span>) : <span className={styles.addPlanning}>+ Add</span>}
                    </button>
                    <button className={styles.expandRow} type="button" aria-expanded={expanded} aria-controls={expanded ? `schedule-detail-${id}` : undefined} aria-label={`${expanded ? "Hide" : "Show"} intelligence details for ${event?.title || "scheduled event"}`} onClick={() => {
                      if (!expanded && event) trackWebsiteActivity("conference_details_open", { eventId: id });
                      setExpandedScheduleIds((previous) => {
                        const next = new Set(previous);
                        if (next.has(id)) next.delete(id); else next.add(id);
                        return next;
                      });
                    }}><span className={styles.compactDetailsLabel}>Details</span><span className={styles.expandChevron} aria-hidden="true">{expanded ? "▾" : "›"}</span></button>
                  </div>
                  {expanded ? <div id={`schedule-detail-${id}`} className={styles.scheduleExpanded} role="region" aria-label={`Planning for ${event?.title || "scheduled event"}`}>
                    {event ? <div className={styles.eventIntelligence}>
                      {intelligence ? <div className={styles.intelligenceGroups}>
                        <div id={`schedule-attendance-${id}`} className={`${styles.intelligenceGroup} ${styles.characterPanel}`}>
                          <h3><IntelligenceIcon kind="users" /> Attendance</h3>
                          <div className={styles.briefStack} role="group" aria-label="Attendance">
                            {participationMarks.slice(0, 2).map(({ key, label, icon, tone }) => <button key={key} type="button" className={`${styles.briefAction} ${planningTone(tone)} ${entry?.[key] ? styles.choiceSelected : ""}`} aria-pressed={Boolean(entry?.[key])} onClick={() => togglePlanning(id, (current) => ({ ...current, [key]: !current[key] }))}><PlanningGlyph icon={icon} /> {label}</button>)}
                          </div>
                          {intelligence.access.length ? <div className={styles.briefSection}><dl><div className={styles.intelligenceField}><dt>Access Model</dt><dd className={styles.accessValues}>{intelligence.access.map((value) => <span className={/open registration/i.test(value) ? styles.accessOpen : /invitation only/i.test(value) ? styles.accessInvite : /professional|qualified/i.test(value) ? styles.accessQualified : styles.accessNeutral} key={value}>{value}</span>)}</dd></div></dl></div> : null}
                        </div>
                        <div className={`${styles.intelligenceGroup} ${styles.signalsPanel}`}>
                          <h3><IntelligenceIcon kind="signal" /> Our Involvement</h3>
                          <div className={styles.briefStack} role="group" aria-label="Our involvement">
                            {participationMarks.slice(2).map(({ key, label, icon, tone }) => <button key={key} type="button" className={`${styles.briefAction} ${planningTone(tone)} ${entry?.[key] ? styles.choiceSelected : ""}`} aria-pressed={Boolean(entry?.[key])} onClick={() => togglePlanning(id, (current) => ({ ...current, [key]: !current[key] }))}><PlanningGlyph icon={icon} /> {label}</button>)}
                          </div>
                        </div>
                        <div id={`schedule-audience-${id}`} className={`${styles.intelligenceGroup} ${styles.audiencePanel}`}>
                          <h3><IntelligenceIcon kind="users" /> Audience &amp; Objectives</h3>
                          <dl>{intelligence.audience.map((field) => <div className={styles.intelligenceField} key={field.label}><dt>{field.label}</dt><dd>{field.values.join(", ") || "Not listed"}</dd></div>)}</dl>
                          <div className={styles.briefSection} role="group" aria-label="Looking to meet">
                            <div className={styles.briefSectionLabel}>Looking to Meet</div>
                            <div className={styles.briefAudienceGrid}>{audienceMarks.map(({ value, label, abbreviation, tone }) => <button type="button" key={value} className={`${styles.briefAction} ${planningTone(tone)} ${entry?.targetAudiences.includes(value) ? styles.choiceSelected : ""}`} aria-pressed={Boolean(entry?.targetAudiences.includes(value))} onClick={() => togglePlanning(id, (current) => ({ ...current, targetAudiences: current.targetAudiences.includes(value) ? current.targetAudiences.filter((item) => item !== value) : [...current.targetAudiences, value] }))}><PlanningGlyph abbreviation={abbreviation} /> {label}</button>)}</div>
                          </div>
                        </div>
                      </div> : null}
                      {intelligence?.insight ? <div className={styles.intelligenceInsight}><h3><IntelligenceIcon kind="radar" /><span>CCD</span> <span className={styles.insightAccent}>Insight</span></h3><p>{intelligence.insight}</p></div> : null}
                      {overlaps.length ? <div className={styles.intelligenceContext}><details className={styles.overlapDetails}>
                        <summary><span className={styles.contextHeading}>Schedule Context</span><span>{overlaps.length} overlapping scheduled {overlaps.length === 1 ? "event" : "events"}</span><span className={styles.contextAction}>View Overlapping Events <span aria-hidden="true">▾</span></span></summary>
                        {timeline?.days.length ? <div className={styles.timelineVisual}>
                          <div className={styles.timelineGrid} style={{ gridTemplateColumns: `minmax(145px, 1.6fr) repeat(${timeline.days.length}, minmax(27px, 1fr))` }}>
                            <span className={styles.timelineCorner} />{timeline.days.map((day) => <span className={styles.timelineDay} key={day}>{timelineDayLabel(day)}</span>)}
                            {timeline.rows.map(({ event: rowEvent, start, end, offset, span }, index) => <div className={styles.timelineRow} key={rowEvent.id} style={{ gridColumn: `1 / -1`, gridTemplateColumns: `subgrid` }}>
                              <span className={styles.timelineEventLabel}>{index === 0 ? <strong>{rowEvent.title}</strong> : <Link href={`/discovery?schedule=1&eventId=${encodeURIComponent(rowEvent.id)}`}>{rowEvent.title}</Link>}{rowEvent.city ? <small>{[rowEvent.city, rowEvent.state || rowEvent.country].filter(Boolean).join(", ")}</small> : null}</span>
                              <span className={`${styles.timelineBar} ${index === 0 ? styles.timelineCurrent : styles.timelineOverlap}`} style={{ gridColumn: `${offset + 2} / span ${span}` }} title={`${timelineDayLabel(new Date(start).toISOString().slice(0, 10))}${start === end ? "" : `–${timelineDayLabel(new Date(end).toISOString().slice(0, 10))}`}`} />
                            </div>)}
                          </div>
                        </div> : null}
                        <ul className={styles.timelineList}>{overlaps.map((other) => <li key={other.id}><Link href={`/discovery?schedule=1&eventId=${encodeURIComponent(other.id)}`}>{other.title}</Link><span>{timelineDayLabel(other.startDate)}{other.endDate && other.endDate !== other.startDate ? `–${timelineDayLabel(other.endDate)}` : ""}{other.city ? ` · ${[other.city, other.state || other.country].filter(Boolean).join(", ")}` : ""}</span></li>)}</ul>
                      </details></div> : null}
                      <div className={styles.eventActionFooter} aria-label="Event actions">
                        {officialUrl ? <a className={styles.eventAction} href={officialUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackWebsiteActivity("official_link_open", { eventId: id })}><IntelligenceIcon kind="link" />Event Link</a> : <span className={`${styles.eventAction} ${styles.eventActionUnavailable}`} title="Official event website unavailable"><IntelligenceIcon kind="link" />Event Link unavailable</span>}
                        <AddToCalendar title={event.title} startDate={event.startDate} endDate={event.endDate} location={[event.venue, event.city, event.state || event.country].filter(Boolean).join(", ")} description={[event.organizer && `Organizer: ${event.organizer}`, event.conferenceType && `Conference Type: ${event.conferenceType}`].filter(Boolean).join("\n")} url={officialUrl} fullWidth workspaceAction triggerIcon={<IntelligenceIcon kind="calendar" />} />
                        <Link className={styles.eventAction} href={`/discovery?schedule=1&eventId=${encodeURIComponent(id)}`} onClick={() => trackWebsiteActivity("conference_details_open", { eventId: id })}><IntelligenceIcon kind="profile" />Full Event Profile</Link>
                      </div>
                    </div> : <div className={styles.state}>Conference intelligence is unavailable while this event is outside the current approved index.</div>}
                  </div> : null}
                </div>;
              })}
            </div>
            </div> : null}
          {participationError ? <div className={styles.actionError} role="alert">{participationError}</div> : null}
        </Section>

        <Section id="my-lists" title="Lists" description="Organize, research and evaluate conferences of interest." icon="lists" tone="teal" count={countLabel(listsStatus, lists.length, lists.length === 1 ? "list" : "lists")} open={listsOpen} onToggle={() => setListsOpen((value) => !value)} actions={listsStatus === "ready" && lists.length ? <div className={styles.bulkLists}>
          <label><input className={styles.listSelect} type="checkbox" checked={selectedManagementListIds.size === lists.length} onChange={(event) => setSelectedManagementListIds(event.target.checked ? new Set(lists.map((list) => list.id)) : new Set())} /> Select All Lists</label>
          {selectedManagementListIds.size ? <><button type="button" disabled={bulkListsBusy || listsBusy} onClick={() => void shareLists([...selectedManagementListIds])}>Share</button><button type="button" disabled={bulkListsBusy || listsBusy} onClick={() => void deleteSelectedLists()}>Delete</button><button type="button" aria-label="Clear list selection" title="Clear list selection" onClick={() => setSelectedManagementListIds(new Set())}>×</button></> : null}
        </div> : undefined}>
          {listsStatus === "loading" ? <div className={styles.state}>Loading your lists...</div> :
            listsStatus === "error" ? <div className={styles.state}>{listsError}<button className={styles.retry} type="button" onClick={() => void refreshLists()}>Retry</button></div> :
            listsStatus === "ready" && !lists.length ? <div className={styles.state}>No saved lists yet. <Link href="/discovery">Select events in Discovery</Link> to create one.</div> :
            listsStatus === "ready" ? <>
              {listRenameError ? <div className={styles.actionError} role="alert">{listRenameError}</div> : null}
              {lists.map((list) => {
                const listDisplay = listDisplays[list.id] || "compact";
                return <div className={styles.listBlock} id={`my-list-${list.id}`} key={list.id}>
              <div className={styles.listHeader} data-expanded={expandedListIds.has(list.id)}>
                <input className={styles.listSelect} type="checkbox" aria-label={`Select list ${list.name}`} checked={selectedManagementListIds.has(list.id)} onChange={(event) => setSelectedManagementListIds((previous) => { const next = new Set(previous); if (event.target.checked) next.add(list.id); else next.delete(list.id); return next; })} />
                <div className={styles.listHeaderMain}>
                  <InlineNameEditor name={list.name} kind="list" onRename={(name) => renameList(list.id, name)} onError={setListRenameError} />
                  <div className={styles.listHeaderMeta}>{list.eventIds.length} {list.eventIds.length === 1 ? "event" : "events"} · {list.createdAt ? `Created ${savedDate(list.createdAt)}` : "Saved conference list"}</div>
                </div>
                <div className={styles.listHeaderControls}>
                  <ListCalendarSync listId={list.id} listName={list.name} status={calendarStatus} />
                  <div className={styles.displayMode} role="group" aria-label={`${list.name} display`}>
                    <button type="button" aria-pressed={listDisplay === "compact"} onClick={() => setListDisplays((previous) => ({ ...previous, [list.id]: "compact" }))}><ToolbarIcon kind="table" />Compact</button>
                    <button type="button" aria-pressed={listDisplay === "detailed"} onClick={() => setListDisplays((previous) => ({ ...previous, [list.id]: "detailed" }))}><ToolbarIcon kind="list" />Detailed</button>
                  </div>
                </div>
                <button className={styles.listExpand} type="button" aria-label={`${expandedListIds.has(list.id) ? "Collapse" : "Expand"} ${list.name}`} aria-expanded={expandedListIds.has(list.id)} onClick={() => { setListHydrationRequested(true); setExpandedListIds((previous) => { const next = new Set(previous); if (next.has(list.id)) next.delete(list.id); else next.add(list.id); return next; }); }}><span aria-hidden="true">›</span></button>
              </div>
              {expandedListIds.has(list.id) ? <div className={styles.listEvents} data-display={listDisplay}>
                {!list.eventIds.length ? <div className={styles.state}>No tracked events in this list.</div> :
                  (listDetailStatus === "loading" || listDetailStatus === "idle") && list.eventIds.every((id) => !listDetails.has(id)) ? <div className={styles.state}>Loading tracked events...</div> :
                  listDetailStatus === "error" && list.eventIds.every((id) => !listDetails.has(id)) ? <div className={styles.state}>Could not load event details. The list is unchanged.</div> :
                  list.eventIds.map((id, index) => {
                    const event = listDetails.get(id);
                    const scheduled = eventIds.includes(id);
                    const context = listMarketContext[id];
                    const parts = event ? toDateRangeParts(event.startDate, event.endDate) : null;
                    const isMultiDay = Boolean(parts?.dayRange.includes("–"));
                    const cityLabel = event ? [event.city, event.state].filter(Boolean).join(", ") : "";
                    const venue = (event?.venue || "").trim();
                    const normalizedVenue = venue.toLowerCase().replace(/[^a-z0-9]/g, "");
                    const normalizedCity = cityLabel.toLowerCase().replace(/[^a-z0-9]/g, "");
                    const venueLine = venue && normalizedVenue && normalizedCity && !normalizedCity.includes(normalizedVenue) && !normalizedVenue.includes(normalizedCity) ? venue : "";
                    return <div className={styles.listEvent} key={id}>
                      {event && context && parts ? <DiscoveryEventCard
                        savedListCard
                        variant={listDisplay === "detailed" || expandedListCardKeys.has(`${list.id}:${id}`) ? "detailed" : "compact"}
                        onToggleExpanded={listDisplay === "compact" ? () => {
                          const key = `${list.id}:${id}`;
                          if (!expandedListCardKeys.has(key)) trackWebsiteActivity("conference_details_open", { eventId: id });
                          setExpandedListCardKeys((previous) => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
                        } : undefined}
                        e={event} index={index} selected={selectedEventIds.has(id)} scheduled={scheduled}
                        isHot={context.isHot} isCluster={context.isCluster} isFeatured={context.isFeatured}
                        parts={parts} isMultiDay={isMultiDay}
                        dayRangeDisplay={isMultiDay ? parts.dayRange.replace("–", " – ") : parts.dayRange}
                        dowRangeDisplay={isMultiDay ? parts.dowRange.replace("–", " – ") : parts.dowRange}
                        eventYear={new Date(`${event.startDate}T00:00:00Z`).getUTCFullYear()}
                        visibleBadges={context.visibleBadges} cityLabel={cityLabel} venueLine={venueLine}
                        signalAccent={context.signalAccent} marketSignal={context.marketSignal}
                        relatedLine={context.relatedLine} hasRelatedMarketView={context.hasRelatedMarketView}
                        sameCityWeekCount={context.sameCityWeekCount} themeTags={(event.industry || "").split(",").map((tag) => tag.trim()).filter(Boolean)}
                        externalUrl={buildEventLink(event)} classificationDisplayTags={discoveryCardTags(event)}
                        matchedHotWeek={context.matchedHotWeek} weekStart={context.weekStart} matchedCluster={context.matchedCluster}
                        hoveredCardId={hoveredListCardId} setHoveredCardId={setHoveredListCardId}
                        focusedEventId={null} firstResultCardRef={firstListCardRef}
                        onCardSelect={() => toggleListSelection(id)} onToggleSelect={toggleListSelection}
                        onHotWeek={(from, to) => openListRange(from, to)}
                        onCluster={(from, to, city) => openListRange(from, to, city)}
                        onRelated={openListRange} onClassification={openListClassification}
                        isClassificationActive={() => false}
                      /> : <div className={styles.state}>{listDetailStatus === "loading" ? "Loading conference details..." : "Conference details unavailable. This event remains in your list."}</div>}
                    </div>;
                  })}
                {participationError ? <div className={styles.actionError} role="alert">{participationError}</div> : null}
              </div> : null}
            </div>; })}
            </> : null}
        </Section>

        <Section id="my-market-views" title="Saved Filter Sets" description="Access and restore saved conference filtering criteria." icon="bookmark" tone="purple" count={countLabel(viewsStatus, views.length, views.length === 1 ? "set" : "sets")} open={viewsOpen} onToggle={() => setViewsOpen((value) => !value)} calendarIndicator={<CalendarActivityIndicator kind="views" status={calendarStatus} />}>
          {viewsStatus === "loading" ? <div className={styles.state}>Loading saved filter sets...</div> :
            viewsStatus === "error" ? <div className={styles.state}>{viewsError}<button className={styles.retry} type="button" onClick={() => void refreshSavedViews()}>Retry</button></div> :
            viewsStatus === "ready" && !views.length ? <div className={styles.state}>No saved filter sets yet. <Link href="/market-view">Open Market Intel</Link> to save one.</div> :
            viewsStatus === "ready" ? <>
              {viewActionError ? <div className={styles.actionError} role="alert">{viewActionError}</div> : null}
              {views.map((view) => <div className={styles.savedViewRow} key={view.id}>
                <div className={styles.savedViewMain}>
                  <div className={styles.savedViewName}><InlineNameEditor name={view.name} kind="view" onRename={(name) => renameSavedView(view.id, name)} onError={setViewActionError} /></div>
                  {savedViewCriteria(view).length ? <div className={styles.savedViewPills} aria-label={`Saved filters for ${view.name}`}>
                    {savedViewCriteria(view).map((pill) => <span className={styles.savedViewPill} key={pill.key}>{pill.label}</span>)}
                  </div> : null}
                  <div className={styles.savedViewMeta}>{view.source === "market-view" ? "Market Intel" : "Discovery"}{view.eventCount !== null ? ` · ${view.eventCount} events when saved` : ""}{view.createdAt ? ` · Saved ${savedDate(view.createdAt)}` : ""}</div>
                </div>
                <div className={styles.savedViewActions}>
                  <Link className={styles.savedViewLoad} href={`/${view.source}?savedView=${encodeURIComponent(view.id)}`}>Load Filter Set</Link>
                  <button className={styles.savedViewDelete} type="button" aria-label={`Delete filter set ${view.name}`} title={`Delete filter set ${view.name}`} disabled={viewsBusy} onClick={() => {
                    setViewActionError("");
                    void deleteSavedView(view.id).catch((error) => setViewActionError(error instanceof Error ? error.message : "Could not delete this view. Try again."));
                  }}>×</button>
                </div>
              </div>)}
            </> : null}
        </Section>
      </section>

      <ControlPanel
          syncDescription="Sync the approved conference index. Your personal schedule is separate."
          quickActionsHelp={<ContextHelpIcon title="Control Panel" ariaLabel="Help: Control Panel" compact items={[
            { label: "Selected events", description: "Manage selected conferences in Schedule or Lists below." },
            { label: "Clear and Share", description: "Clear the current selection or share links to selected conferences." },
            { label: "Saved Filter Sets", description: "Save and restore conference filtering criteria below." },
          ]} />}
          calendarModeIcons={{ index: <SnapshotIcon kind="bookmark" />, schedule: <SnapshotIcon kind="schedule" /> }}
          selectedCount={selectedEventIds.size}
          workspace={{
            selectedIds: [...selectedEventIds],
            onClearSelection: () => { setSelectedScheduleIds(new Set()); setSelectedListIds(new Set()); },
            onProcessed: (ids) => {
              setSelectedScheduleIds((previous) => new Set(excludeProcessedSelection([...previous], ids)));
              setSelectedListIds((previous) => new Set(excludeProcessedSelection([...previous], ids)));
            },
            schedule: {
              ids: eventIds, status: scheduleStatus, busy: scheduleBusy, events: detailStatus === "ready" ? [...details.values()] : null,
              add: (ids) => addToSchedule(ids),
              remove: async (ids) => { for (const id of ids) if (!await removeFromSchedule(id)) return false; return true; },
              view: () => { setScheduleOpen(true); document.getElementById("my-schedule")?.scrollIntoView({ block: "nearest" }); },
            },
            lists: {
              items: lists, status: listsStatus, busy: listsBusy, create: createList,
              add: addEventsToList, remove: removeEventsFromList, view: viewList,
              rename: renameList, delete: deleteList,
              share: (id) => { void shareLists([id]); },
            },
            views: {
              items: views, status: viewsStatus, busy: viewsBusy,
              create: () => window.location.assign("/market-view"),
              view: (view) => window.location.assign(`/${view.source}?savedView=${encodeURIComponent(view.id)}`),
              rename: renameSavedView, delete: deleteSavedView,
            },
          }}
          quickActionsMessage={railActionMessage || undefined}
          calendarPlatforms={[
            { label: "Google", brand: "google", onClick: () => openCalendarFeed("Google") },
            { label: "Apple", brand: "apple", onClick: () => openCalendarFeed("Apple") },
            { label: "Outlook", brand: "outlook", onClick: () => openCalendarFeed("Outlook") },
          ]}
          quickActions={[
            { label: "Clear Selection", kind: "clear", accent: "#9fc3ff", description: "Deselect selected conferences without changing filters.", disabled: selectedEventIds.size === 0, onClick: () => { setSelectedScheduleIds(new Set()); setSelectedListIds(new Set()); } },
            { label: "Share Selected", kind: "share", accent: "#8fd0ff", description: "Open an email draft with links to selected events.", disabled: !selectedEventIds.size, onClick: shareScheduleSelection },
            { label: "Save Filter Set", kind: "saveView", accent: "#68d5c3", description: "Open Market Intel to save its current filters.", onClick: () => window.location.assign("/market-view") },
            { label: "Save Selected", kind: "saveSelected", accent: "#f6bd60", description: "Select event cards in Discovery to save them.", onClick: () => setRailActionMessage("Select event cards in Discovery to save them to a list.") },
            { label: "Add to Schedule", kind: "schedule", accent: "#51d6c6", description: "Select event cards in Discovery to add them to your schedule.", onClick: () => setRailActionMessage("Select event cards in Discovery to add them to your schedule.") },
          ]}
          savedSections={[
            { title: "Schedule", icon: "lists", count: eventIds.length, countLabel: countLabel(scheduleStatus, eventIds.length, "events"), isOpen: scheduleRailOpen, onToggle: () => setScheduleRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-schedule" onClick={() => setScheduleOpen(true)}>Open schedule</a></div> },
            { title: "Lists", icon: "lists", count: lists.length, countLabel: countLabel(listsStatus, lists.length, "saved"), isOpen: listsRailOpen, onToggle: () => setListsRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-lists" onClick={() => setListsOpen(true)}>Open lists</a></div> },
            { title: "Saved Filter Sets", icon: "views", count: views.length, countLabel: countLabel(viewsStatus, views.length, "saved"), isOpen: viewsRailOpen, onToggle: () => setViewsRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-market-views" onClick={() => setViewsOpen(true)}>Open filter sets</a></div> },
          ]}
      />
    </div>
  );
}
