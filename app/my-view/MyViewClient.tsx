"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ControlPanel from "../components/platform/ControlPanel";
import FilterMatchingControl from "../components/platform/FilterMatchingControl";
import SharedFilterRail, { type PlatformFiltersState, type PlatformFilterOptions, type PlatformFilterSection, type PlatformFilterKey } from "../components/platform/SharedFilterRail";
import type { DiscoveryEvent, DiscoveryPage } from "../../lib/discoveryDataset";
import { useEventSchedule, type ScheduleParticipation, type ScheduleTargetAudience } from "../../lib/supabase/useEventSchedule";
import { useMyLists } from "../../lib/supabase/useMyLists";
import { useSavedViews } from "../../lib/supabase/useSavedViews";
import { promoteTrackedEvent } from "../../lib/supabase/promoteTrackedEvent";
import { groupScheduleRows, overlappingScheduleEvents, scheduleDateLabel } from "../../lib/schedulePresentation";
import { scheduleIntelligenceGroups } from "../../lib/scheduleIntelligencePresentation";
import { buildScheduleCalendarExport } from "../../lib/scheduleCalendarExport";
import styles from "./MyViewClient.module.css";

type EventPage = { events: DiscoveryEvent[]; nextCursor: string | null };
type DetailStatus = "idle" | "loading" | "ready" | "error";
type ScheduleFilter = "all" | "self" | "team" | "sponsoring" | "presenting" | "meetings";
type EditorSection = "participation" | "audience";
const blankParticipation: ScheduleParticipation = {
  attendanceScope: null, isSponsoring: false, isPresenting: false, isTakingMeetings: false, targetAudiences: [],
};
const meetingAudiences: { value: ScheduleTargetAudience; label: string }[] = [
  { value: "public_companies", label: "Public Companies" },
  { value: "private_companies", label: "Private Companies" },
  { value: "investors", label: "Investors" },
  { value: "service_providers", label: "Service Providers" },
];
const scheduleFilters: { key: ScheduleFilter; label: string; matches: (entry: ScheduleParticipation) => boolean }[] = [
  { key: "all", label: "All", matches: () => true },
  { key: "self", label: "I'm attending", matches: (entry) => entry.attendanceScope === "self" },
  { key: "team", label: "Team attending", matches: (entry) => entry.attendanceScope === "team" },
  { key: "sponsoring", label: "Sponsoring", matches: (entry) => entry.isSponsoring },
  { key: "presenting", label: "Presenting", matches: (entry) => entry.isPresenting },
  { key: "meetings", label: "Taking meetings", matches: (entry) => entry.isTakingMeetings },
];

function ParticipationEditor({ value, onChange, onSave, onCancel, saving, submitLabel, visibleSection = "all" }: {
  value: ScheduleParticipation; onChange: (value: ScheduleParticipation) => void;
  onSave: () => void; onCancel: () => void; saving: boolean; submitLabel: string; visibleSection?: EditorSection | "all";
}) {
  const participationFocus = useRef<HTMLButtonElement>(null);
  const audienceFocus = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    (visibleSection === "audience" ? audienceFocus : participationFocus).current?.focus();
  }, [visibleSection]);

  return <div className={`${styles.participationEditor} ${styles.compactEditor}`}>
    {visibleSection !== "audience" ? <>
    <div className={styles.compactField} role="group" aria-label="Who's attending">
      <div className={styles.compactLegend}>Who&apos;s attending</div>
      <div className={styles.participationChoices}>
        <button ref={participationFocus} type="button" className={`${styles.choiceChip} ${styles.choiceSelf} ${value.attendanceScope === "self" ? styles.choiceSelected : ""}`} aria-pressed={value.attendanceScope === "self"} onClick={() => onChange({ ...value, attendanceScope: "self" })}>I&apos;m attending</button>
        <button type="button" className={`${styles.choiceChip} ${styles.choiceTeam} ${value.attendanceScope === "team" ? styles.choiceSelected : ""}`} aria-pressed={value.attendanceScope === "team"} onClick={() => onChange({ ...value, attendanceScope: "team" })}>Team attending</button>
      </div>
    </div>
    <div className={styles.compactField} role="group" aria-label="Participation">
      <div className={styles.compactLegend}>Participation</div>
      <div className={styles.participationChoices}>
        <button type="button" className={`${styles.choiceChip} ${styles.choiceSponsoring} ${value.isSponsoring ? styles.choiceSelected : ""}`} aria-pressed={value.isSponsoring} onClick={() => onChange({ ...value, isSponsoring: !value.isSponsoring })}>Sponsoring</button>
        <button type="button" className={`${styles.choiceChip} ${styles.choicePresenting} ${value.isPresenting ? styles.choiceSelected : ""}`} aria-pressed={value.isPresenting} onClick={() => onChange({ ...value, isPresenting: !value.isPresenting })}>Presenting</button>
        <button type="button" className={`${styles.choiceChip} ${styles.choiceMeetings} ${value.isTakingMeetings ? styles.choiceSelected : ""}`} aria-pressed={value.isTakingMeetings} onClick={() => onChange({ ...value, isTakingMeetings: !value.isTakingMeetings })}>Taking meetings</button>
      </div>
    </div>
    </> : null}
    {visibleSection !== "participation" ? <div className={`${styles.compactField} ${styles.meetingField}`} role="group" aria-label="Looking to meet">
      <div className={styles.compactLegend}>Looking to meet</div>
      <div className={styles.participationChoices}>
        {meetingAudiences.map(({ value: audience, label }, index) => <button key={audience} ref={index === 0 ? audienceFocus : undefined} type="button"
          className={`${styles.choiceChip} ${styles.choiceMeeting} ${value.targetAudiences.includes(audience) ? styles.choiceSelected : ""}`}
          aria-pressed={value.targetAudiences.includes(audience)}
          onClick={() => onChange({ ...value, targetAudiences: value.targetAudiences.includes(audience)
            ? value.targetAudiences.filter((item) => item !== audience) : [...value.targetAudiences, audience] })}>{label}</button>)}
      </div>
    </div> : null}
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

type SnapshotIconKind = "schedule" | "lists" | "views" | "next" | "city" | "category" | "audience" | "sector";

function SnapshotIcon({ kind }: { kind: SnapshotIconKind }) {
  const common = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (kind === "schedule") return <svg {...common}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18M8 15h3M14 15h2" /></svg>;
  if (kind === "lists") return <svg {...common}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
  if (kind === "views") return <svg {...common}><path d="M5 3h10l4 4v14H5zM15 3v5h4M9 13h6M9 17h4" /></svg>;
  if (kind === "next") return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  if (kind === "city") return <svg {...common}><path d="M12 22s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z" /><circle cx="12" cy="11" r="2.8" /></svg>;
  if (kind === "category") return <svg {...common}><path d="M3 3v18h18M7 15v3M12 10v8M17 6v12" /></svg>;
  if (kind === "audience") return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="10" cy="7" r="3" /></svg>;
  return <svg {...common}><path d="M4 20V9M10 20V4M16 20v-8M22 20v-5M2 20h22" /></svg>;
}

function Section({ id, title, count, open, onToggle, children, className }: { id: string; title: string; count: string; open: boolean; onToggle: () => void; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={`${styles.section} ${className || ""}`}>
      <button className={styles.sectionHead} type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-content`}>
        <span className={styles.sectionName}>{title}</span>
        <span className={styles.sectionCount}>{count} {open ? "▾" : "▸"}</span>
      </button>
      {open ? <div id={`${id}-content`} className={styles.sectionBody}>{children}</div> : null}
    </section>
  );
}

export default function MyViewClient() {
  const { eventIds, entries, status: scheduleStatus, error: scheduleError, busy: scheduleBusy, refreshSchedule, addToSchedule, setParticipation } = useEventSchedule();
  const { lists, status: listsStatus, error: listsError, busy: listsBusy, refreshLists, createList, addEventsToList, removeEventsFromList } = useMyLists();
  const { views, status: viewsStatus, error: viewsError, refreshSavedViews } = useSavedViews();
  const [scheduleOpen, setScheduleOpen] = useState(true);
  const [listsOpen, setListsOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [details, setDetails] = useState<Map<string, DiscoveryEvent>>(new Map());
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
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("all");
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<Set<string>>(new Set());
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [saveListChoice, setSaveListChoice] = useState("new");
  const [scheduleDisplay, setScheduleDisplay] = useState<"compact" | "detailed">("compact");
  const [expandedScheduleIds, setExpandedScheduleIds] = useState<Set<string>>(new Set());
  const [expandedListId, setExpandedListId] = useState<string | null>(null);
  const [listDetails, setListDetails] = useState<Map<string, DiscoveryEvent>>(new Map());
  const [listDetailStatus, setListDetailStatus] = useState<DetailStatus>("idle");
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleEditorSection, setScheduleEditorSection] = useState<EditorSection>("participation");
  const [travelOpenId, setTravelOpenId] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<{ listId: string; eventId: string } | null>(null);
  const [participationDraft, setParticipationDraft] = useState<ScheduleParticipation>(blankParticipation);
  const [participationError, setParticipationError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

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

  const openCalendarFeed = (platform: "Google" | "Apple" | "Outlook") => {
    const icsUrl = `${window.location.origin}/api/ics`;
    const webcalUrl = icsUrl.replace(/^https?:\/\//, "webcal://");
    if (platform === "Google") {
      window.open(`https://calendar.google.com/calendar/u/0/r/settings/addbyurl?cid=${encodeURIComponent(webcalUrl)}`, "_blank", "noopener,noreferrer");
    } else if (platform === "Outlook") {
      window.open(`/help/outlook-calendar?feedUrl=${encodeURIComponent(icsUrl)}`, "_blank", "noopener,noreferrer");
    } else {
      window.open(webcalUrl, "_blank", "noopener,noreferrer");
    }
  };

  useEffect(() => {
    if (scheduleStatus !== "ready" || !eventIds.length) {
      setDetails(new Map());
      setDetailStatus("idle");
      return;
    }
    const controller = new AbortController();
    setDetails(new Map());
    setDetailStatus("loading");
    setDetailError("");

    async function hydrate() {
      try {
        const found = new Map<string, DiscoveryEvent>();
        for (let offset = 0; offset < eventIds.length; offset += 25) {
          const params = new URLSearchParams({ schedule: "1", scheduleInsight: "1", limit: "30" });
          eventIds.slice(offset, offset + 25).forEach((id) => params.append("eventId", id));
          const response = await fetch(`/api/events?${params}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error("Could not load scheduled conference details.");
          const page = await response.json() as EventPage;
          page.events.forEach((event) => found.set(event.id, event));
        }
        if (!controller.signal.aborted) {
          setDetails(found);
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
  }, [scheduleStatus, eventIds, detailRetry]);

  const expandedList = lists.find((list) => list.id === expandedListId);
  const expandedEventIds = expandedList?.eventIds;
  useEffect(() => {
    if (!expandedEventIds?.length) {
      setListDetails(new Map());
      setListDetailStatus("idle");
      return;
    }
    const controller = new AbortController();
    setListDetailStatus("loading");
    async function hydrateList(ids: string[]) {
      try {
        const found = new Map<string, DiscoveryEvent>();
        for (let offset = 0; offset < ids.length; offset += 25) {
          const params = new URLSearchParams({ schedule: "1", limit: "30" });
          ids.slice(offset, offset + 25).forEach((id) => params.append("eventId", id));
          const response = await fetch(`/api/events?${params}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error("Could not load tracked events.");
          const page = await response.json() as EventPage;
          page.events.forEach((event) => found.set(event.id, event));
        }
        if (!controller.signal.aborted) { setListDetails(found); setListDetailStatus("ready"); }
      } catch {
        if (!controller.signal.aborted) setListDetailStatus("error");
      }
    }
    void hydrateList(expandedEventIds);
    return () => controller.abort();
  }, [expandedEventIds]);

  const detailRows = useMemo(() => eventIds.map((id) => ({ id, event: details.get(id) })), [eventIds, details]);
  const scheduleEntriesById = useMemo(() => new Map(entries.map((entry) => [entry.eventId, entry])), [entries]);
  const orderedScheduleRows = useMemo(() => [...detailRows].sort((a, b) =>
    (a.event?.startDate || "9999-12-31").localeCompare(b.event?.startDate || "9999-12-31") ||
    (a.event?.title || a.id).localeCompare(b.event?.title || b.id)
  ), [detailRows]);
  const filteredScheduleRows = useMemo(() => orderedScheduleRows.filter(({ id }) =>
    scheduleFilters.find((filter) => filter.key === scheduleFilter)?.matches(scheduleEntriesById.get(id) || blankParticipation)
  ), [orderedScheduleRows, scheduleEntriesById, scheduleFilter]);

  useEffect(() => {
    if (scheduleStatus !== "ready") {
      setSelectedScheduleIds(new Set());
      setSaveMenuOpen(false);
    }
  }, [scheduleStatus]);

  const downloadScheduleCalendar = (scope: "selected" | "filtered") => {
    const ids = scope === "selected" ? [...selectedScheduleIds] : filteredScheduleRows.map(({ id }) => id);
    if (!ids.length) {
      setRailActionMessage(scope === "selected" ? "Select scheduled events first." : "No scheduled events match this filter.");
      return;
    }
    const events = ids.flatMap((id) => details.get(id) ? [details.get(id)!] : []);
    const { content, eventCount } = buildScheduleCalendarExport(events, scope === "selected" ? "Selected Schedule Events" : "Filtered My Schedule");
    if (!eventCount) {
      setRailActionMessage("No dated event details are available to export.");
      return;
    }
    const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `my-schedule-${scope}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setRailActionMessage(eventCount === ids.length
      ? `Downloaded ${eventCount} scheduled ${eventCount === 1 ? "event" : "events"} as an ICS file.`
      : `Downloaded ${eventCount} of ${ids.length} scheduled events. Events without current dated details were omitted.`);
  };

  const shareScheduleSelection = () => {
    const selected = [...selectedScheduleIds].flatMap((id) => details.get(id) ? [details.get(id)!] : []).slice(0, 20);
    if (!selected.length) {
      setRailActionMessage("No current event details are available to share.");
      return;
    }
    const lines = selected.map((event) => [
      `• ${event.title}`,
      `  Date: ${event.startDate}${event.endDate && event.endDate !== event.startDate ? ` to ${event.endDate}` : ""}`,
      `  Location: ${[event.city, event.state || event.country].filter(Boolean).join(", ") || "Location TBD"}`,
      `  Event URL: ${event.website || event.sourcePage || `${window.location.origin}/discovery?eventId=${encodeURIComponent(event.id)}`}`,
    ].join("\n")).join("\n\n");
    window.location.href = `mailto:?subject=${encodeURIComponent("Selected scheduled conferences")}&body=${encodeURIComponent(`Selected Conferences:\n\n${lines}`)}`;
    setRailActionMessage(selectedScheduleIds.size > 20 ? "The email draft includes the first 20 selected events." : "Email draft opened for selected events.");
  };

  const saveScheduleSelection = async () => {
    const ids = [...selectedScheduleIds];
    if (!ids.length) return;
    try {
      if (saveListChoice === "new") {
        const name = window.prompt("List name", `Saved Conference List ${lists.length + 1}`);
        if (name === null) return;
        if (!await createList(name, ids)) return;
      } else if (!await addEventsToList(saveListChoice, ids)) return;
      setSelectedScheduleIds(new Set());
      setSaveMenuOpen(false);
      setSaveListChoice("new");
      setRailActionMessage(`${ids.length} scheduled ${ids.length === 1 ? "event" : "events"} saved to My Lists.`);
    } catch (error) {
      setRailActionMessage(error instanceof Error ? error.message : "Could not save selected events. Try again.");
    }
  };
  const scheduleMonthGroups = useMemo(() => groupScheduleRows(filteredScheduleRows), [filteredScheduleRows]);
  const hydratedScheduleEvents = useMemo(() => orderedScheduleRows.flatMap(({ event }) => event ? [event] : []), [orderedScheduleRows]);
  const overlapsById = useMemo(() => new Map(hydratedScheduleEvents.map((event) =>
    [event.id, overlappingScheduleEvents(event, hydratedScheduleEvents)]
  )), [hydratedScheduleEvents]);

  useEffect(() => {
    if (!eventIds.length) {
      setExpandedScheduleIds(new Set());
      setEditingScheduleId(null);
      setTravelOpenId(null);
    }
  }, [eventIds.length]);

  const beginScheduleEdit = (eventId: string, section: EditorSection) => {
    setTravelOpenId(null);
    if (editingScheduleId === eventId && scheduleEditorSection === section) return;
    const entry = scheduleEntriesById.get(eventId);
    setParticipationDraft(entry ? { attendanceScope: entry.attendanceScope, isSponsoring: entry.isSponsoring, isPresenting: entry.isPresenting, isTakingMeetings: entry.isTakingMeetings, targetAudiences: [...entry.targetAudiences] } : blankParticipation);
    setParticipationError("");
    setPromoting(null);
    setEditingScheduleId(eventId);
    setScheduleEditorSection(section);
  };
  const beginPromotion = (listId: string, eventId: string) => {
    setParticipationDraft(blankParticipation);
    setParticipationError("");
    setEditingScheduleId(null);
    setPromoting({ listId, eventId });
  };
  const saveParticipation = async () => {
    setActionBusy(true);
    setParticipationError("");
    try {
      if (editingScheduleId) {
        if (!await setParticipation(editingScheduleId, participationDraft)) return;
        setEditingScheduleId(null);
      } else if (promoting) {
        const { listId, eventId } = promoting;
        const result = await promoteTrackedEvent(eventId, listId,
          (ids) => addToSchedule(ids, participationDraft), removeEventsFromList);
        setPromoting(null);
        if (result === "added-but-tracked") {
          setParticipationError("Added to Schedule, but could not remove it from this list. Use Remove from list to retry.");
        }
      }
    } catch {
      setParticipationError(editingScheduleId
        ? "Could not save participation. Try again."
        : "Could not add to Schedule. The event remains in your list. Try again.");
    } finally { setActionBusy(false); }
  };
  const removeTrackedScheduled = async (listId: string, eventId: string) => {
    setActionBusy(true);
    setParticipationError("");
    try { await removeEventsFromList(listId, [eventId]); }
    catch { setParticipationError("Could not remove this event from the list. It remains in Schedule."); }
    finally { setActionBusy(false); }
  };
  const { topCity, topCategory, topAudience, topSector, nextEvent } = useMemo(() => {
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
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const upcoming = scheduledEvents
      .map((event) => ({ event, date: new Date(`${event.startDate}T00:00:00`) }))
      .filter(({ date }) => !Number.isNaN(date.getTime()) && date >= today)
      .sort((a, b) => a.date.getTime() - b.date.getTime() || a.event.title.localeCompare(b.event.title) || a.event.id.localeCompare(b.event.id))[0];
    return {
      topCity,
      topCategory: mostCommonScheduledValue(scheduledEvents, "conferenceType"),
      topAudience: mostCommonScheduledValue(scheduledEvents, "targetAudience"),
      topSector: mostCommonScheduledValue(scheduledEvents, "industry"),
      nextEvent: upcoming ? upcoming.date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—",
    };
  }, [detailRows]);
  const countLabel = (status: string, count: number, noun: string) => status === "loading" ? "Loading..." : status === "error" ? "Unavailable" : `${count} ${noun}`;
  const signedOut = [scheduleStatus, listsStatus, viewsStatus].includes("anonymous");
  const derivedStatsReady = scheduleStatus === "ready" && (!eventIds.length || detailStatus === "ready");
  const derivedStatsLoading = scheduleStatus === "loading" || (scheduleStatus === "ready" && eventIds.length > 0 && (detailStatus === "idle" || detailStatus === "loading"));
  const derivedValue = (value: string) => derivedStatsReady ? value : derivedStatsLoading ? "…" : "—";
  const activityStats: { label: string; value: string; icon: SnapshotIconKind; accent: string }[] = [
    { label: "Scheduled Events", value: scheduleStatus === "ready" ? String(eventIds.length) : scheduleStatus === "loading" ? "…" : "—", icon: "schedule", accent: "#38bdf8" },
    { label: "Saved Lists", value: listsStatus === "ready" ? String(lists.length) : listsStatus === "loading" ? "…" : "—", icon: "lists", accent: "#2dd4bf" },
    { label: "Saved Views", value: viewsStatus === "ready" ? String(views.length) : viewsStatus === "loading" ? "…" : "—", icon: "views", accent: "#a78bfa" },
    { label: "Next Event", value: derivedValue(nextEvent), icon: "next", accent: "#fbbf24" },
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
            onClear={() => openDiscovery()}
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
            <h1 className={styles.heading}>Your Conference Workspace</h1>
            <p className={styles.intro}>Keep the conferences that matter to you organized in one place.</p>
            <p className={styles.supporting}>Build your schedule, create focused event lists, and return to saved market views as your conference plans and priorities evolve.</p>
          </div>
        </header>
        <div className={styles.snapshot} aria-label="Personal Schedule Snapshot">
          {[activityStats, profileStats].map((row, index) => (
            <div className={styles.snapshotRow} key={index}>
              {row.map(({ label, value, icon, accent }) => (
                <div className={styles.snapshotItem} key={label}>
                  <span className={styles.snapshotIcon} style={{ color: accent }}><SnapshotIcon kind={icon} /></span>
                  <span className={styles.snapshotLabel}>{label}</span>
                  <strong className={styles.snapshotValue} title={value}>{value}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
        {signedOut ? <div className={styles.state}>Your session has ended. <Link href="/account/sign-in?next=%2Fmy-view">Sign in</Link> to reopen My View.</div> : null}

        <Section id="my-schedule" className={styles.scheduleSection} title="My Schedule" count={countLabel(scheduleStatus, eventIds.length, eventIds.length === 1 ? "event" : "events")} open={scheduleOpen} onToggle={() => setScheduleOpen((value) => !value)}>
          {scheduleStatus === "ready" && eventIds.length ? <div className={styles.scheduleToolbar}>
            <div className={styles.displayMode} role="group" aria-label="Schedule display">
              <button type="button" aria-pressed={scheduleDisplay === "compact"} onClick={() => setScheduleDisplay("compact")}>Compact</button>
              <button type="button" aria-pressed={scheduleDisplay === "detailed"} onClick={() => setScheduleDisplay("detailed")}>Detailed</button>
            </div>
            <div className={styles.expandUtilities}>
              <button type="button" onClick={() => setExpandedScheduleIds(new Set(filteredScheduleRows.map(({ id }) => id)))}>Expand All</button>
              <button type="button" onClick={() => setExpandedScheduleIds(new Set())}>Collapse All</button>
            </div>
          </div> : null}
          {scheduleStatus === "ready" && eventIds.length ? <div className={styles.scheduleFilters} aria-label="Filter My Schedule">
            {scheduleFilters.map((filter) => {
              const count = entries.filter(filter.matches).length;
              return <button key={filter.key} type="button" className={scheduleFilter === filter.key ? styles.activeFilter : undefined} aria-pressed={scheduleFilter === filter.key} onClick={() => { setScheduleFilter(filter.key); setSelectedScheduleIds(new Set()); setSaveMenuOpen(false); setRailActionMessage(""); }}>
                {filter.label} <span className={count ? undefined : styles.zeroCount}>{count}</span>
              </button>;
            })}
          </div> : null}
          {scheduleStatus === "loading" ? <div className={styles.state}>Loading your schedule...</div> :
            scheduleStatus === "error" ? <div className={styles.state}>{scheduleError}<button className={styles.retry} type="button" onClick={() => void refreshSchedule()}>Retry</button></div> :
            scheduleStatus === "ready" && !eventIds.length ? <div className={styles.state}>No scheduled conferences yet. <Link href="/discovery">Explore Discovery</Link> to add one.</div> :
            scheduleStatus === "ready" && detailStatus === "loading" ? <div className={styles.state}>Loading conference details...</div> :
            scheduleStatus === "ready" && detailStatus === "error" ? <div className={styles.state}>{detailError}<button className={styles.retry} type="button" onClick={() => setDetailRetry((value) => value + 1)}>Retry</button></div> :
            scheduleStatus === "ready" && !filteredScheduleRows.length ? <div className={styles.state}>No scheduled conferences match this filter.</div> :
            scheduleStatus === "ready" ? scheduleMonthGroups.map((group) => <div className={styles.scheduleMonth} key={group.key}>
              <div className={styles.monthHeading}><span>{group.label}</span><span>{group.rows.length} {group.rows.length === 1 ? "event" : "events"}</span></div>
              <div className={styles.scheduleGroupHead} aria-hidden="true"><span>Event Info</span><span>Your Plan</span></div>
              <div className={styles.scheduleColumnHead} aria-hidden="true">
                <span>Date</span><span>Event</span><span>Location</span><span>Participation</span><span>Target Audience</span><span>Travel</span><span>Details</span>
              </div>
              {group.rows.map(({ id, event }) => {
                const entry = scheduleEntriesById.get(id);
                const expanded = expandedScheduleIds.has(id);
                const overlaps = overlapsById.get(id) || [];
                const intelligence = event ? scheduleIntelligenceGroups(event) : null;
                const dateParts = scheduleDateLabel(event?.startDate || "", event?.endDate || "").split(" · ");
                const participation = [
                  entry?.attendanceScope === "self" ? { label: "I'm attending", className: styles.planSelf } : entry?.attendanceScope === "team" ? { label: "Team attending", className: styles.planTeam } : null,
                  entry?.isSponsoring ? { label: "Sponsoring", className: styles.planSponsoring } : null,
                  entry?.isPresenting ? { label: "Presenting", className: styles.planPresenting } : null,
                  entry?.isTakingMeetings ? { label: "Taking meetings", className: styles.planMeetings } : null,
                ].filter((value): value is { label: string; className: string } => value !== null);
                const audiences = meetingAudiences.filter(({ value }) => entry?.targetAudiences.includes(value)).map(({ value, label }) => ({
                  label: value === "public_companies" ? "Public Cos" : value === "private_companies" ? "Private Cos" : label,
                  className: value === "public_companies" ? styles.audiencePublic : value === "private_companies" ? styles.audiencePrivate : value === "investors" ? styles.audienceInvestors : styles.audienceServices,
                }));
                return <div className={styles.scheduleItem} data-selected={selectedScheduleIds.has(id)} key={id}>
                  <div className={styles.scheduleSummary}>
                    <div className={styles.scheduleDateCell}>
                      <input className={styles.scheduleSelect} type="checkbox" aria-label={`Select ${event?.title || "scheduled event"}`} checked={selectedScheduleIds.has(id)} onChange={() => setSelectedScheduleIds((previous) => {
                        const next = new Set(previous);
                        if (next.has(id)) next.delete(id); else next.add(id);
                        return next;
                      })} />
                      <span>{dateParts[0]}</span>{dateParts[1] ? <strong>{dateParts[1]}</strong> : null}
                    </div>
                    <div className={styles.scheduleIdentity}>
                      <div className={styles.rowTitle}>{event?.title || "Conference details unavailable"}</div>
                      <div className={styles.rowMeta}>{event ? [event.organizer, event.conferenceType || event.eventFeatures || event.industry].filter(Boolean).join(" · ") : "This saved event is not in the current approved event index. It remains in your schedule."}</div>
                      {scheduleDisplay === "detailed" && event ? <div className={styles.detailedMeta}>
                        {[event.venue, event.format].filter(Boolean).join(" · ")}
                        {overlaps.length ? <span>{overlaps.length} overlapping scheduled {overlaps.length === 1 ? "event" : "events"}</span> : null}
                      </div> : null}
                    </div>
                    <div className={styles.scheduleLocation} data-label="Location">{event ? [event.city, event.state || event.country].filter(Boolean).join(", ") || "—" : "—"}</div>
                    <button className={styles.planningCell} type="button" data-label="Participation" aria-label={`Edit participation for ${event?.title || "scheduled event"}`} aria-expanded={editingScheduleId === id && scheduleEditorSection === "participation"} aria-controls={editingScheduleId === id ? `schedule-editor-${id}` : undefined} onClick={() => beginScheduleEdit(id, "participation")}>
                      {participation.length ? participation.map(({ label, className }) => <span className={`${styles.planningPill} ${className}`} key={label}>{label}</span>) : <span className={styles.addPlanning}>+ Add</span>}
                    </button>
                    <button className={styles.planningCell} type="button" data-label="Target Audience" aria-label={`Edit target audience for ${event?.title || "scheduled event"}`} aria-expanded={editingScheduleId === id && scheduleEditorSection === "audience"} aria-controls={editingScheduleId === id ? `schedule-editor-${id}` : undefined} onClick={() => beginScheduleEdit(id, "audience")}>
                      {audiences.length ? audiences.map(({ label, className }) => <span className={`${styles.planningPill} ${className}`} key={label}>{label}</span>) : <span className={styles.addPlanning}>+ Add</span>}
                    </button>
                    <button className={styles.planningCell} type="button" data-label="Travel" aria-label={`Travel planning for ${event?.title || "scheduled event"} (coming soon)`} aria-expanded={travelOpenId === id} aria-controls={travelOpenId === id ? `schedule-travel-${id}` : undefined} onClick={() => { setEditingScheduleId(null); setTravelOpenId(travelOpenId === id ? null : id); }}><span className={styles.addPlanning}>+ Add travel</span></button>
                    <button className={styles.expandRow} type="button" aria-expanded={expanded} aria-controls={expanded ? `schedule-detail-${id}` : undefined} aria-label={`${expanded ? "Hide" : "Show"} intelligence details for ${event?.title || "scheduled event"}`} onClick={() => {
                      setExpandedScheduleIds((previous) => {
                        const next = new Set(previous);
                        if (next.has(id)) next.delete(id); else next.add(id);
                        return next;
                      });
                    }}><span>Details</span><span className={styles.expandChevron} aria-hidden="true">{expanded ? "▾" : "›"}</span></button>
                  </div>
                  {editingScheduleId === id ? <div id={`schedule-editor-${id}`} className={styles.planningEditor}>
                    <ParticipationEditor value={participationDraft} visibleSection={scheduleEditorSection} onChange={setParticipationDraft} onSave={() => void saveParticipation()} onCancel={() => setEditingScheduleId(null)} saving={actionBusy || scheduleBusy} submitLabel="Save" />
                  </div> : null}
                  {travelOpenId === id ? <div id={`schedule-travel-${id}`} className={styles.travelStub} role="status">Travel planning is coming soon.</div> : null}
                  {expanded ? <div id={`schedule-detail-${id}`} className={styles.scheduleExpanded}>
                    {event ? <div className={styles.eventIntelligence}>
                      <div className={styles.intelligenceHeader}>
                        <h2>Event Intelligence</h2>
                        <Link className={styles.rowAction} href={`/discovery?schedule=1&eventId=${encodeURIComponent(id)}`}>Open Full Event Profile →</Link>
                      </div>
                      {event.cccInsight ? <div className={styles.intelligenceInsight}><h3>CCC Insight</h3><p>{event.cccInsight}</p></div> : null}
                      {intelligence && (intelligence.character.length || intelligence.signals.length || intelligence.audienceAccess.length) ? <div className={styles.intelligenceGroups}>
                        {intelligence.character.length ? <div className={styles.intelligenceGroup}><h3>Event Character</h3><div className={styles.signalTags}>{intelligence.character.map((value) => <span key={value}>{value}</span>)}</div></div> : null}
                        {intelligence.signals.length ? <div className={styles.intelligenceGroup}><h3>Market Signals</h3><div className={styles.signalTags}>{intelligence.signals.map((value) => <span key={value}>{value}</span>)}</div></div> : null}
                        {intelligence.audienceAccess.length ? <div className={styles.intelligenceGroup}><h3>Audience &amp; Access</h3><div className={styles.signalTags}>{intelligence.audienceAccess.map((value) => <span key={value}>{value}</span>)}</div></div> : null}
                      </div> : null}
                      {overlaps.length ? <div className={styles.intelligenceContext}>
                        <h3>Schedule Context</h3>
                        <p>{overlaps.length} overlapping scheduled {overlaps.length === 1 ? "event" : "events"} in this window</p>
                        <details className={styles.overlapDetails}><summary>View Overlapping Events →</summary><ul>{overlaps.map((other) => <li key={other.id}>{other.title} · {dateLabel(other.startDate)}</li>)}</ul></details>
                      </div> : null}
                      {!event.cccInsight && !intelligence?.character.length && !intelligence?.signals.length && !intelligence?.audienceAccess.length && !overlaps.length ? <p className={styles.intelligenceUnavailable}>Additional intelligence is not available for this event.</p> : null}
                    </div> : <div className={styles.state}>Conference intelligence is unavailable while this event is outside the current approved index.</div>}
                  </div> : null}
                </div>;
              })}
            </div>) : null}
          {editingScheduleId && participationError ? <div className={styles.actionError} role="alert">{participationError}</div> : null}
        </Section>

        <Section id="my-lists" title="My Saved Lists" count={countLabel(listsStatus, lists.length, "lists")} open={listsOpen} onToggle={() => setListsOpen((value) => !value)}>
          {listsStatus === "loading" ? <div className={styles.state}>Loading your lists...</div> :
            listsStatus === "error" ? <div className={styles.state}>{listsError}<button className={styles.retry} type="button" onClick={() => void refreshLists()}>Retry</button></div> :
            listsStatus === "ready" && !lists.length ? <div className={styles.state}>No saved lists yet. <Link href="/discovery">Select events in Discovery</Link> to create one.</div> :
            listsStatus === "ready" ? lists.map((list) => <div className={styles.listBlock} key={list.id}>
              <div className={styles.row}>
                <div className={styles.rowMain}>
                  <button className={styles.listToggle} type="button" aria-expanded={expandedListId === list.id} onClick={() => setExpandedListId(expandedListId === list.id ? null : list.id)}>{list.name} <span aria-hidden="true">{expandedListId === list.id ? "▾" : "▸"}</span></button>
                  <div className={styles.rowMeta}>{list.eventIds.length} tracked events{list.createdAt ? ` · Created ${savedDate(list.createdAt)}` : ""}</div>
                </div>
                <Link className={styles.rowAction} href={`/discovery?savedList=${encodeURIComponent(list.id)}`}>Load list</Link>
              </div>
              {expandedListId === list.id ? <div className={styles.listEvents}>
                {!list.eventIds.length ? <div className={styles.state}>No tracked events in this list.</div> :
                  (listDetailStatus === "loading" || listDetailStatus === "idle") ? <div className={styles.state}>Loading tracked events...</div> :
                  listDetailStatus === "error" ? <div className={styles.state}>Could not load event details. The list is unchanged.</div> :
                  list.eventIds.map((id) => {
                    const event = listDetails.get(id);
                    const scheduled = eventIds.includes(id);
                    return <div className={styles.listEvent} key={id}>
                      <div className={styles.rowMain}>
                        <div className={styles.rowTitle}>{event?.title || "Conference details unavailable"}</div>
                        <div className={styles.rowMeta}>{event ? [dateLabel(event.startDate), [event.city, event.state || event.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ") : "This tracked event is not in the current approved event index. It remains in your list."}</div>
                      </div>
                      <div className={styles.rowActions}>
                        {scheduled ? <><span className={styles.inSchedule}>In Schedule</span><button className={styles.rowActionButton} type="button" disabled={actionBusy || listsBusy} onClick={() => void removeTrackedScheduled(list.id, id)}>Remove from list</button></> :
                          <button className={styles.rowActionButton} type="button" disabled={actionBusy || listsBusy} onClick={() => beginPromotion(list.id, id)}>Add to Schedule</button>}
                      </div>
                      {promoting?.listId === list.id && promoting.eventId === id ? <ParticipationEditor value={participationDraft} onChange={setParticipationDraft} onSave={() => void saveParticipation()} onCancel={() => setPromoting(null)} saving={actionBusy || scheduleBusy || listsBusy} submitLabel="Add to Schedule" /> : null}
                    </div>;
                  })}
                {participationError ? <div className={styles.actionError} role="alert">{participationError}</div> : null}
              </div> : null}
            </div>) : null}
        </Section>

        <Section id="my-market-views" title="My Market Views" count={countLabel(viewsStatus, views.length, "views")} open={viewsOpen} onToggle={() => setViewsOpen((value) => !value)}>
          {viewsStatus === "loading" ? <div className={styles.state}>Loading saved views...</div> :
            viewsStatus === "error" ? <div className={styles.state}>{viewsError}<button className={styles.retry} type="button" onClick={() => void refreshSavedViews()}>Retry</button></div> :
            viewsStatus === "ready" && !views.length ? <div className={styles.state}>No saved views yet. <Link href="/market-view">Open Market View</Link> to save one.</div> :
            viewsStatus === "ready" ? views.map((view) => <div className={styles.row} key={view.id}>
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>{view.name}</div>
                <div className={styles.rowMeta}>{view.source === "market-view" ? "Market View" : "Discovery"}{view.eventCount !== null ? ` · ${view.eventCount} events when saved` : ""}{view.createdAt ? ` · Saved ${savedDate(view.createdAt)}` : ""}</div>
              </div>
              <Link className={styles.rowAction} href={`/${view.source}?savedView=${encodeURIComponent(view.id)}`}>Load view</Link>
            </div>) : null}
        </Section>
      </section>

      <ControlPanel
          description="Export, save, sync, and manage selected conferences."
          syncDescription="Sync the approved conference index. Your personal schedule is separate."
          selectedCount={selectedScheduleIds.size}
          quickActionsMessage={scheduleStatus === "ready" ? <>{filteredScheduleRows.length} visible in My Schedule.{railActionMessage ? <> {railActionMessage}</> : null}</> : railActionMessage || undefined}
          calendarPlatforms={[
            { label: "Google", brand: "google", onClick: () => openCalendarFeed("Google") },
            { label: "Apple", brand: "apple", onClick: () => openCalendarFeed("Apple") },
            { label: "Outlook", brand: "outlook", onClick: () => openCalendarFeed("Outlook") },
          ]}
          quickActions={[
            { label: "Select all visible", kind: "select", accent: "#8fd0ff", description: "Select every scheduled event visible under the current My Schedule filter.", disabled: scheduleStatus !== "ready" || !filteredScheduleRows.length, onClick: () => { setSelectedScheduleIds(new Set(filteredScheduleRows.map(({ id }) => id))); setRailActionMessage(""); } },
            { label: "Clear selection", kind: "clear", accent: "#9fc3ff", description: "Deselect all scheduled events.", disabled: !selectedScheduleIds.size, onClick: () => { setSelectedScheduleIds(new Set()); setSaveMenuOpen(false); setRailActionMessage(""); } },
            { label: "Add Selected to Calendar", kind: "calendar", accent: "#8fd0ff", description: "Download a one-time ICS file for selected scheduled events.", disabled: !selectedScheduleIds.size || detailStatus !== "ready", onClick: () => downloadScheduleCalendar("selected") },
            { label: "Add Filtered Schedule to Calendar", kind: "calendar", accent: "#68d5c3", description: "Download a one-time ICS file for all currently visible scheduled events.", disabled: !filteredScheduleRows.length || detailStatus !== "ready", onClick: () => downloadScheduleCalendar("filtered") },
            { label: "Share Selected", kind: "share", accent: "#8fd0ff", description: "Open an email draft with up to 20 selected scheduled events and links.", disabled: !selectedScheduleIds.size || detailStatus !== "ready", onClick: shareScheduleSelection },
            { label: "Save Market View", kind: "saveView", accent: "#68d5c3", description: "Open Market View to save its current filters.", onClick: () => window.location.assign("/market-view") },
            { label: "Save Selected", kind: "saveSelected", accent: "#f6bd60", description: "Save selected scheduled events to a new or existing list.", disabled: !selectedScheduleIds.size || listsBusy || listsStatus !== "ready", onClick: () => setSaveMenuOpen((open) => !open), menu: saveMenuOpen ? <div className={styles.saveMenu}>
              <label htmlFor="schedule-save-list">Save Events To</label>
              <select id="schedule-save-list" value={saveListChoice} onChange={(event) => setSaveListChoice(event.target.value)}>
                <option value="new">Create New List</option>
                {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
              </select>
              <button type="button" disabled={listsBusy} onClick={() => void saveScheduleSelection()}>{listsBusy ? "Saving..." : "Save"}</button>
            </div> : undefined },
            { label: "Add to Schedule", kind: "schedule", accent: "#51d6c6", description: "Select event cards in Discovery to add them to your schedule.", onClick: () => setRailActionMessage("Select event cards in Discovery to add them to your schedule.") },
          ]}
          savedSections={[
            { title: "My Event Schedule", icon: "lists", count: eventIds.length, countLabel: countLabel(scheduleStatus, eventIds.length, "events"), isOpen: scheduleRailOpen, onToggle: () => setScheduleRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-schedule" onClick={() => setScheduleOpen(true)}>Open schedule</a></div> },
            { title: "My Lists", icon: "lists", count: lists.length, countLabel: countLabel(listsStatus, lists.length, "saved"), isOpen: listsRailOpen, onToggle: () => setListsRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-lists" onClick={() => setListsOpen(true)}>Open lists</a></div> },
            { title: "Saved Views", icon: "views", count: views.length, countLabel: countLabel(viewsStatus, views.length, "saved"), isOpen: viewsRailOpen, onToggle: () => setViewsRailOpen((value) => !value), children: <div className={styles.state} style={{ padding: "0 14px 12px" }}><a href="#my-market-views" onClick={() => setViewsOpen(true)}>Open views</a></div> },
          ]}
      />
    </div>
  );
}
