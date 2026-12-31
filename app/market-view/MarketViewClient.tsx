"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import SharedFilterRail from "../components/platform/SharedFilterRail";
import FilterMatchingControl, { type FilterMatchMode } from "../components/platform/FilterMatchingControl";
import ControlPanel from "../components/platform/ControlPanel";
import ContextHelpIcon from "../components/platform/ContextHelpIcon";
import { getCachedEventPage, getOrFetchEventPage, seedEventPage } from "../components/platform/eventDataCache";
import { useEventSchedule } from "../../lib/supabase/useEventSchedule";
import { useMyLists } from "../../lib/supabase/useMyLists";
import { useSavedViews, type SavedViewFilters } from "../../lib/supabase/useSavedViews";
import { savedViewHref, useLoadedCalendarView } from "../../lib/useLoadedCalendarView";
import { useWorkspaceIdentity } from "../../lib/supabase/useWorkspaceIdentity";
import { workspacePreferenceKey } from "../../lib/supabase/workspacePreferences";
import { accountsEnabled } from "../../lib/accountsVisibility";
import { openCalendarSubscription } from "../../lib/calendarSubscriptionClient";
import { useWebsiteActivitySignals } from "../../lib/useWebsiteActivitySignals";
import { activityFilterCategory } from "../../lib/websiteActivity";

const quickActions = ["Clear Selection", "Share Selected", "Save Filter Set", "Save Selected", "Add to Schedule"];

type FilterOptions = {
  cities: string[];
  regions: string[];
  countries: string[];
  states: string[];
  themes: string[];
  publicCompanySectors?: string[];
  conferenceTypes: string[];
  issuers: string[];
  targetAudiences?: string[];
  companyParticipants?: string[];
  eventFeatures?: string[];
  accessModels?: string[];
  marketCaps?: string[];
  organizers: string[];
  marketFocuses: string[];
};

type AggregateStats = {
  events: number;
  issuerAccess: number;
  investorHeavy: number;
  highestActivityWeek: { label: string; count: number } | null;
  leadingSector: { label: string; count: number } | null;
  quickFeeds: {
    investorConferences: number;
    healthcareConferences: number;
    privateMarkets: number;
    canadaEvents: number;
    upcoming30: number;
    hotWeeks: number;
  };
};

type LeaderboardContext = Record<string, {
  leadLabel: string;
  leadCount: number;
  leadDetail?: string;
  rowContext: Record<string, string>;
  signalRead: string;
}>;

type AnalyticalFieldCoverage = {
  universeCount: number;
  populatedCount: number;
  coveragePct: number;
};

type MarketAnalytics = {
  monthCounts?: { month: string; count: number }[];
  cityCounts: [string, number][];
  organizerCounts: [string, number][];
  industryCounts?: [string, number][];
  investmentFocusCounts?: [string, number][];
  eventFeaturesCounts?: [string, number][];
  companyParticipantsCounts?: [string, number][];
  regionCounts?: [string, number][];
  fieldCoverage?: {
    conferenceType: AnalyticalFieldCoverage;
    industry: AnalyticalFieldCoverage;
    investmentFocus: AnalyticalFieldCoverage;
    targetAudience: AnalyticalFieldCoverage;
    companyParticipants: AnalyticalFieldCoverage;
    eventFeatures: AnalyticalFieldCoverage;
    accessModel: AnalyticalFieldCoverage;
    marketCap: AnalyticalFieldCoverage;
    region: AnalyticalFieldCoverage;
  };
  themeCounts: [string, number][];
  focusCounts: [string, number][];
  categoryCounts: [string, number][];
  formatCounts: [string, number][];
  sectorCounts: [string, number][];
  eventCharacterCounts: [string, number][];
  issuerParticipationCounts: [string, number][];
  weekCounts: { weekStart: string; count: number }[];
  monthMovement?: {
    windows: { key: string; label: string; startDate: string; endDate: string; rangeLabel: string; count: number; change: number | null; pct: number | null }[];
    sectorMovers: { label: string; count: number; change: number | null; pct: number | null }[];
    characterMovers: { label: string; count: number; change: number | null; pct: number | null }[];
    accessMovers: { label: string; count: number; change: number | null; pct: number | null }[];
  };
  leaderboardContext?: LeaderboardContext;
  leaderboardWindows?: Record<"30" | "60" | "90", {
    total: number;
    startDate?: string;
    endDate?: string;
    cityCounts: [string, number][];
    organizerCounts: [string, number][];
    sectorCounts: [string, number][];
    focusCounts: [string, number][];
    eventCharacterCounts: [string, number][];
    issuerParticipationCounts: [string, number][];
    leaderboardContext: LeaderboardContext;
  }>;
  weekInsights: Record<string, {
    topAudience: string;
    topFocus: string;
    topIssuerParticipation: string;
    topCity: string;
    topCities: string[];
    investorHeavyCount: number;
    issuerHeavyCount: number;
    typeLabel: string;
    actionLine: string;
  }>;
};

type LeaderboardWindowDays = 30 | 60 | 90;
const leaderboardWindowOptions = [30, 60, 90] as const;

type MarketViewPageData = {
  events?: ForecastEvent[];
  total: number;
  nextCursor: string | null;
  filterOptions: FilterOptions;
  aggregates: AggregateStats;
  allAggregates: AggregateStats;
  marketAnalytics: MarketAnalytics;
  allMarketAnalytics: MarketAnalytics;
  rollingMarketMovement?: NonNullable<MarketAnalytics["monthMovement"]>;
  marketViewIntelligence?: any;
  allMarketViewIntelligence?: any;
};

type FiltersState = SavedViewFilters;

type MultiFilterKey = Exclude<keyof FiltersState, "dateRange">;

const DEFAULT_FILTERS: FiltersState = {
  dateRange: "all",
  country: [],
  region: [],
  state: [],
  cities: [],
  sectorThemes: [],
  publicCompanySectors: [],
  conferenceType: [],
  issuerParticipation: [],
  targetAudience: [],
  companyParticipants: [],
  eventFeatures: [],
  accessModel: [],
  marketCap: [],
  organizer: [],
  marketFocus: [],
};

type ForecastMode = "hotWeeks" | "clusters";

const forecastModes: Record<ForecastMode, { label: string; title: string; description: string; icon: string }> = {
  hotWeeks: {
    label: "Hot Weeks",
    title: "Market Signal Forecast: Hot Weeks",
    description: "Weeks where event volume, issuer access, investor attendance, and industry signals concentrate around the same dates.",
    icon: "◷",
  },
  clusters: {
    label: "Event Clusters",
    title: "Market Signal Forecast: Event Clusters",
    description: "Metro-based planning windows where upcoming conferences overlap by timing, industry, access, or audience signal.",
    icon: "◎",
  },
};

type HotWeek = {
  weekStart: string;
  weekEnd: string;
  label: string;
  count: number;
  cityCount: number;
  topCities: string[];
  eventCharacter: string;
  publicCompanySector: string;
  focus: string;
  signal: string;
  summary: string;
  detail: string;
  supportingContext: string;
};

type HotWeekEvent = {
  id: string;
  title: string;
  startDate: string;
  city: string;
  state: string;
};

type ForecastEvent = HotWeekEvent;

function eventLocation(event: Partial<ForecastEvent>) {
  return [event.city, event.state].filter(Boolean).join(", ");
}

function discoveryHref({ fromDate, toDate, cities = [], eventIds = [] }: { fromDate: string; toDate: string; cities?: string[]; eventIds?: string[] }) {
  const params = new URLSearchParams();
  if (fromDate) params.set("startDate", fromDate);
  if (toDate) params.set("endDate", toDate);
  if (cities.length === 1) params.set("city", cities[0]);
  eventIds.forEach((eventId) => params.append("eventId", eventId));
  return `/discovery?${params.toString()}`;
}

function leaderboardDiscoveryHref({ title, label, fromDate, toDate }: { title: string; label: string; fromDate?: string; toDate?: string }) {
  const params = new URLSearchParams();
  params.set("filterMode", "and");
  params.set("sort", "soonest");
  if (fromDate) params.set("startDate", fromDate);
  if (toDate) params.set("endDate", toDate);

  if (title === "Top Metros") params.append("city", label);
  else if (title === "Top Organizers") params.append("organizer", label);
  else if (title === "Top Industries") params.append("industry", label);
  else if (title === "Top Investment Focuses") params.append("investmentFocus", label);
  else if (title === "Top Company Participant Profiles") params.append("companyParticipants", label);
  else if (title === "Top Event Features") params.append("eventFeatures", label);

  return `/discovery?${params.toString()}`;
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function formatWeekLabel(weekStart: string, weekEnd: string) {
  const start = new Date(`${weekStart}T00:00:00Z`);
  const end = new Date(`${weekEnd}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return weekStart;
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const startMonth = month.format(start);
  const endMonth = month.format(end);
  const startDay = start.getUTCDate();
  const endDay = end.getUTCDate();
  return startMonth === endMonth ? `${startMonth} ${startDay}-${endDay}` : `${startMonth} ${startDay}-${endMonth} ${endDay}`;
}

function compactForecastText(value: string, maxLength = 132) {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength).replace(/\s+\S*$/, "")}...`;
}

function displayAccessLabel(label: string) {
  return /no issuer participation/i.test(label) ? "Limited Issuer Access" : label;
}

function changeAmountLabel(change: number | null) {
  if (change === null) return null;
  return `${change > 0 ? "+" : ""}${change}`;
}

function windowMovementLabel(window: { key: string; count: number; change: number | null }) {
  if (window.key === "prior") return "Baseline context";
  if (window.key === "current") return "Current window";
  if (window.key === "next") return changeAmountLabel(window.change) ? `${changeAmountLabel(window.change)} vs current window` : window.count > 0 ? "New in next window" : "No current-window baseline";
  if (window.key === "following") return changeAmountLabel(window.change) ? `${changeAmountLabel(window.change)} vs next window` : window.count > 0 ? "New in following window" : "No next-window baseline";
  return "30-day window";
}

function moverMovementLabel(row: { count: number; change: number | null }) {
  const change = changeAmountLabel(row.change);
  if (change) return change;
  return row.count > 0 ? "New" : "No baseline";
}

function leaderboardInsightPrefix(title: string) {
  if (title === "Top Metros") return "Anchor market";
  if (title === "Top Organizers") return "Lead organizer";
  if (title === "Top Event Features") return "Leading feature";
  if (title === "Top Industries") return "Leading industry";
  if (title === "Top Investment Focuses") return "Leading focus";
  return "Leading profile";
}

function movementTone(change: number | null) {
  if ((change || 0) > 0) return "hot";
  if ((change || 0) < 0) return "cold";
  return "flat";
}

function Bar({ label, value, tone = "blue", count, share }: { label: string; value: number; tone?: "blue" | "amber" | "indigo"; count?: number; share?: number }) {
  return (
    <div className="v3-bar-row">
      <span>{label}</span>
      <div className="v3-bar-track"><div className={`v3-bar-fill ${tone}`} style={{ width: `${value}%` }} /></div>
      <strong>{count === undefined ? `${value}%` : `${count} events · ${share ?? value}%`}</strong>
    </div>
  );
}

function CompositionBar({ rank, label, count, share, tone, shareLabel }: { rank: number; label: string; count: number; share: number; tone: "blue" | "indigo"; shareLabel: string }) {
  const fill = tone === "indigo" ? "linear-gradient(90deg,#4f46a5,#818cf8)" : "linear-gradient(90deg,#2563eb,#38bdf8)";
  const glow = tone === "indigo" ? "0 0 9px rgba(129,140,248,.45)" : "0 0 9px rgba(56,189,248,.52)";
  return (
    <div className={`v3-composition-row ${tone}`} style={{ display: "grid", gap: 6, padding: "9px 0 8px", borderTop: "1px solid rgba(120,168,212,.15)" }}>
      <div className="v3-composition-row-head" style={{ display: "grid", gridTemplateColumns: "22px minmax(0, 1fr) auto", gap: 8, alignItems: "center", minWidth: 0 }}>
        <span className="v3-composition-rank" style={{ width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "0 0 22px", border: "1px solid rgba(96,165,250,.34)", borderRadius: 5, background: "rgba(37,99,235,.12)", color: "#8dccff", fontSize: 9, fontWeight: 900 }}>{rank}</span>
        <span className="v3-composition-label" style={{ minWidth: 0, color: "#dcecff", fontSize: 10.5, fontWeight: 750, lineHeight: 1.2, overflowWrap: "anywhere" }}>{label}</span>
        <strong style={{ display: "inline-block", color: "#f1f7ff", fontSize: 10, whiteSpace: "nowrap", textAlign: "right" }}>{formatNumber(count)} <span style={{ color: "#9dbbda", fontSize: 9.5 }}>· {share}%</span></strong>
      </div>
      <div className="v3-composition-track" aria-label={`${label}: ${count} events, ${share}% ${shareLabel.toLowerCase()}`} style={{ display: "block", width: "100%", height: 6, overflow: "hidden", borderRadius: 999, background: "rgba(49,87,125,.38)", boxShadow: "inset 0 1px 1px rgba(0,0,0,.25)" }}>
        <span style={{ display: "block", height: "100%", width: `${Math.max(4, share)}%`, borderRadius: 999, background: fill, boxShadow: glow }} />
      </div>
    </div>
  );
}

function OpenLink({ children = "Inspect" }: { children?: ReactNode }) {
  return <span className="v3-link">{children}</span>;
}

function QuickActionIcon({ kind }: { kind: "clear" | "share" | "saveView" | "saveSelected" }) {
  const common: React.SVGProps<SVGSVGElement> = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  if (kind === "clear") return <svg {...common}><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>;
  if (kind === "share") return <svg {...common}><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" /><path d="M12 16V3" /><path d="m7 8 5-5 5 5" /></svg>;
  if (kind === "saveView") return <svg {...common}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" /><path d="M17 21v-8H7v8" /><path d="M7 3v5h8" /></svg>;
  return <svg {...common}><path d="M12 5v14" /><path d="M5 12h14" /></svg>;
}

function RightRailSectionIcon({ kind }: { kind: "sync" | "actions" | "lists" | "views" | "status" }) {
  const common: React.SVGProps<SVGSVGElement> = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  if (kind === "sync") return <svg {...common}><path d="M8 2v4M16 2v4" /><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></svg>;
  if (kind === "actions") return <svg {...common}><path d="M13 3 4 14h6l-1 7 9-11h-6l1-7Z" /></svg>;
  if (kind === "lists") return <svg {...common}><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1.5 1.5L7.5 5" /><path d="m3.5 12 1.5 1.5L7.5 11" /><path d="m3.5 18 1.5 1.5L7.5 17" /></svg>;
  if (kind === "views") return <svg {...common}><path d="m7 4 5-2 5 2v16l-5-2-5 2Z" /><path d="M12 2v16" /></svg>;
  return <svg {...common}><path d="M3 12h4l3 8 4-16 3 8h4" /></svg>;
}

function FilterSectionIcon({ kind }: { kind: "date" | "location" | "segments" | "participation" | "organizers" }) {
  const common: React.SVGProps<SVGSVGElement> = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  if (kind === "date") return <svg {...common} aria-hidden="true"><path d="M8 2v4M16 2v4" /><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" /></svg>;
  if (kind === "location") return <svg {...common} aria-hidden="true"><path d="M12 22s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z" /><circle cx="12" cy="11" r="2.8" /></svg>;
  if (kind === "segments") return <svg {...common} aria-hidden="true"><path d="M3 3v18h18" /><path d="M7 15v3M12 10v8M17 6v12" /></svg>;
  if (kind === "participation") return <svg {...common} aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="3" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a3 3 0 0 1 0 5.74" /></svg>;
  return <svg {...common} aria-hidden="true"><rect x="3" y="3" width="7" height="18" rx="1.5" /><rect x="14" y="7" width="7" height="14" rx="1.5" /><path d="M6.5 7h.01M6.5 11h.01M6.5 15h.01M17.5 11h.01M17.5 15h.01" /></svg>;
}

function QuickViewGlyph({
  kind,
  color = "#e6dbff",
}: {
  kind: "city" | "investor" | "health" | "private" | "tech" | "canada" | "next30" | "next60" | "region";
  color?: string;
}) {
  const common = {
    width: 13,
    height: 13,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (kind === "city") return <svg {...common} aria-hidden="true"><path d="M12 21s7-4.4 7-10a7 7 0 1 0-14 0c0 5.6 7 10 7 10Z" /><circle cx="12" cy="11" r="2.5" /></svg>;
  if (kind === "investor") return <svg {...common} aria-hidden="true"><path d="M3 21h18M5 21V8l7-4 7 4v13M9 12h.01M15 12h.01M9 16h.01M15 16h.01" /></svg>;
  if (kind === "health") return <svg {...common} aria-hidden="true"><path d="M12 21s-7-4.2-9-9.1A5.8 5.8 0 0 1 12 5a5.8 5.8 0 0 1 9 6.9c-2 4.9-9 9.1-9 9.1Z" /><path d="M12 8v8M8 12h8" /></svg>;
  if (kind === "private") return <svg {...common} aria-hidden="true"><path d="M3 7h18M5 7l1-3h12l1 3M5 7v12h14V7M9 12h6" /></svg>;
  if (kind === "canada") return <svg {...common} aria-hidden="true"><path d="M12 3c4.97 0 9 4.03 9 9s-4.03 9-9 9-9-4.03-9-9 4.03-9 9-9Z" /><path d="m12 7 1.2 2.4 2.6.3-1.9 1.8.4 2.6-2.3-1.2-2.3 1.2.4-2.6-1.9-1.8 2.6-.3L12 7Z" /></svg>;
  if (kind === "next60") return <svg {...common} aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18M9 15h6" /></svg>;
  return <svg {...common} aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></svg>;
}

function formatNumber(value: number | undefined) {
  return new Intl.NumberFormat("en-US").format(value || 0);
}

function pctRows(rows: [string, number][] | undefined, limit = 5) {
  const source = (rows || []).filter(([label, value]) => Boolean(label) && value > 0).slice(0, limit);
  const max = Math.max(...source.map(([, value]) => value), 1);
  return source.map(([label, value]) => ({ label, count: value, pct: Math.max(4, Math.round((value / max) * 100)) }));
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="v3-muted-row" style={{ borderBottom: 0 }}>{children}</div>;
}

function ClusterEmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="v3-row" style={{ display: "grid", gap: 6 }}>
      <strong>No qualifying metro planning clusters detected in the current view.</strong>
      <span style={{ color: "#9fb4ca", fontSize: "11px", lineHeight: 1.4 }}>A qualifying cluster requires upcoming conferences in the same metro within an 8-day planning window, with either 3+ distinct events or 2+ events sharing industry, access, investor, or market-focus signals.</span>
      {filtered ? <span style={{ color: "#8fbfff", fontSize: "11px", lineHeight: 1.4 }}>Try the full market or broaden filters to see more cluster signals.</span> : null}
    </div>
  );
}

function clusterLabel(clusterType: string) {
  if (clusterType === "Metro Density Cluster") return "Metro Planning Cluster";
  if (clusterType === "Regional Surge") return "Metro Planning Cluster";
  if (clusterType === "Access Cluster") return "Issuer Access Cluster";
  if (clusterType === "Investor Cluster") return "Investor Relevance Cluster";
  if (clusterType === "Deal Cluster") return "Deal-Making Cluster";
  if (clusterType.endsWith(" Event Character Cluster")) return `${clusterType.replace(" Event Character Cluster", "")} Cluster`;
  return clusterType;
}

function isDefaultFilters(filters: FiltersState) {
  return (
    filters.dateRange === "all" &&
    filters.country.length === 0 &&
    filters.region.length === 0 &&
    filters.state.length === 0 &&
    filters.cities.length === 0 &&
    filters.sectorThemes.length === 0 &&
    filters.publicCompanySectors.length === 0 &&
    filters.conferenceType.length === 0 &&
    filters.issuerParticipation.length === 0 &&
    filters.targetAudience.length === 0 &&
    filters.companyParticipants.length === 0 &&
    filters.eventFeatures.length === 0 &&
    filters.accessModel.length === 0 &&
    filters.marketCap.length === 0 &&
    filters.organizer.length === 0 &&
    filters.marketFocus.length === 0
  );
}

function appendMany(params: URLSearchParams, key: string, values: string[]) {
  values.forEach((value) => {
    if (value) params.append(key, value);
  });
}

function buildMarketViewRequest(
  filters: FiltersState,
  filterMode: FilterMatchMode = "and",
  includeMarketViewIntelligence = true
) {
  const params = new URLSearchParams();
  params.set("limit", "30");
  params.set("dateRange", filters.dateRange);
  params.set("filterMode", filterMode);
  if (includeMarketViewIntelligence) {
    params.set("includeMarketViewIntelligence", "1");
  }
  appendMany(params, "country", filters.country);
  appendMany(params, "region", filters.region);
  appendMany(params, "state", filters.state);
  appendMany(params, "city", filters.cities);
  appendMany(params, "industry", filters.sectorThemes);
  appendMany(params, "publicCompanySector", filters.publicCompanySectors);
  appendMany(params, "conferenceType", filters.conferenceType);
  appendMany(params, "issuerParticipation", filters.issuerParticipation);
  appendMany(params, "targetAudience", filters.targetAudience);
  appendMany(params, "companyParticipants", filters.companyParticipants);
  appendMany(params, "eventFeatures", filters.eventFeatures);
  appendMany(params, "accessModel", filters.accessModel);
  appendMany(params, "marketCap", filters.marketCap);
  appendMany(params, "organizer", filters.organizer);
  appendMany(params, "investmentFocus", filters.marketFocus);
  return params;
}

function buildMarketCalendarParams(filters: FiltersState, filterMode: FilterMatchMode) {
  const params = new URLSearchParams();
  appendMany(params, "country", filters.country);
  appendMany(params, "region", filters.region);
  appendMany(params, "state", filters.state);
  appendMany(params, "city", filters.cities);
  appendMany(params, "industry", filters.sectorThemes);
  appendMany(params, "publicCompanySector", filters.publicCompanySectors);
  appendMany(params, "conferenceType", filters.conferenceType);
  appendMany(params, "issuerParticipation", filters.issuerParticipation);
  appendMany(params, "targetAudience", filters.targetAudience);
  appendMany(params, "companyParticipants", filters.companyParticipants);
  appendMany(params, "eventFeatures", filters.eventFeatures);
  appendMany(params, "accessModel", filters.accessModel);
  appendMany(params, "marketCap", filters.marketCap);
  appendMany(params, "organizer", filters.organizer);
  appendMany(params, "investmentFocus", filters.marketFocus);
  if (filters.dateRange !== "all") params.set("dateRange", filters.dateRange);
  if (filterMode === "or") params.set("filterMode", "or");
  return params;
}

function discoveryCursor(index: number) {
  return btoa(String(index)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function optionLabel(count: number, singular: string, plural = `${singular}s`) {
  return count ? `${count} ${count === 1 ? singular : plural} selected` : "";
}

function FilterSelect({
  label,
  emptyLabel,
  values,
  options,
  onToggle,
}: {
  label: string;
  emptyLabel: string;
  values: string[];
  options: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(event) => {
        onToggle(event.target.value);
        event.currentTarget.value = "";
      }}
    >
      <option value="">{values.length ? optionLabel(values.length, label.toLowerCase().replace(/^public company /, "public ")) : emptyLabel}</option>
      {options.map((option, index) => (
        <option key={`${label}-${option}-${index}`} value={option}>
          {values.includes(option) ? `✓ ${option}` : option}
        </option>
      ))}
    </select>
  );
}

function CalendarBrandGlyph({ brand }: { brand: "google" | "apple" | "outlook" }) {
  if (brand === "google") return <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.56 2.7-3.86 2.7-6.62Z" /><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.82.86-3.06.86-2.35 0-4.33-1.58-5.04-3.7H.96v2.33A9 9 0 0 0 9 18Z" /><path fill="#FBBC05" d="M3.96 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.28-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3-2.33Z" /><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.33l2.58-2.58C13.46.89 11.42 0 9 0A9 9 0 0 0 .96 4.95l3 2.33c.7-2.12 2.69-3.7 5.04-3.7Z" /></svg>;
  if (brand === "apple") return <span style={{ fontSize: "14px", lineHeight: 1, color: "#e2e8f0" }}></span>;
  return <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="none" stroke="#38BDF8" strokeWidth="1.8" /><path d="M3.5 8.5 12 14l8.5-5.5" fill="none" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function MarketViewClient({ initialPage }: { initialPage: MarketViewPageData }) {
  const [filters, setFilters] = useState<FiltersState>(DEFAULT_FILTERS);
  const [filterMode, setFilterMode] = useState<FilterMatchMode>("and");
  const [marketPage, setMarketPage] = useState<MarketViewPageData>(initialPage);
  const [viewScope, setViewScope] = useState<"full" | "filtered">("full");
  const [leaderboardWindowDays, setLeaderboardWindowDays] = useState<LeaderboardWindowDays>(90);
  const [openFilters, setOpenFilters] = useState<Record<string, boolean>>({
    "Date & Timing": false,
    Location: false,
    "Market Segments": false,
    Participation: false,
    Organizers: false,
  });
  const [isFiltering, setIsFiltering] = useState(false);
  const [signalTab, setSignalTab] = useState<ForecastMode>("hotWeeks");
  const [selectedHotWeekIndex, setSelectedHotWeekIndex] = useState(0);
  const [selectedClusterIndex, setSelectedClusterIndex] = useState(0);
  const [hotWeekEvents, setHotWeekEvents] = useState<HotWeekEvent[]>([]);
  const [isLoadingHotWeekEvents, setIsLoadingHotWeekEvents] = useState(false);
  const { eventIds: scheduledEventIds, status: scheduleStatus, error: scheduleError, busy: scheduleBusy, refreshSchedule, addToSchedule, removeFromSchedule, clearSchedule } = useEventSchedule();
  const { lists: savedLists, status: listsStatus, error: listsError, busy: listsBusy, refreshLists, createList, renameList, deleteList, addEventsToList, removeEventsFromList } = useMyLists();
  const { views: savedViews, status: viewsStatus, error: viewsError, busy: viewsBusy, refreshSavedViews, createSavedView, renameSavedView, deleteSavedView } = useSavedViews();
  const workspaceIdentity = useWorkspaceIdentity();
  const [loadedPreferenceIdentity, setLoadedPreferenceIdentity] = useState<string | null>(null);
  useWebsiteActivitySignals({
    ready: workspaceIdentity !== null && workspaceIdentity !== "anonymous" && loadedPreferenceIdentity === workspaceIdentity,
    search: "",
    filterSignature: JSON.stringify([filters, filterMode, viewScope]),
    category: activityFilterCategory(filters),
  });
  const [savedViewsOpen, setSavedViewsOpen] = useState(false);
  const [viewActionMessage, setViewActionMessage] = useState("");
  const [eventScheduleOpen, setEventScheduleOpen] = useState(false);
  const [savedListsOpen, setSavedListsOpen] = useState(false);
  const [scheduleActionMessage, setScheduleActionMessage] = useState("");

  useEffect(() => {
    setLoadedPreferenceIdentity(null);
    setFilterMode("and");
    setFilters(DEFAULT_FILTERS);
    setViewScope("full");
    if (!workspaceIdentity) return;
    try {
      const modeFromUrl = new URLSearchParams(window.location.search).get("filterMode");
      const savedMode = localStorage.getItem(workspacePreferenceKey(workspaceIdentity, "filterMode"));
      setFilterMode(modeFromUrl === "or" || (!modeFromUrl && savedMode === "or") ? "or" : "and");
    } catch {
      // Keep the default Match All mode when browser storage is unavailable.
    }
    setLoadedPreferenceIdentity(workspaceIdentity);
  }, [workspaceIdentity]);

  useEffect(() => {
    if (!workspaceIdentity || loadedPreferenceIdentity !== workspaceIdentity) return;
    try {
      localStorage.setItem(workspacePreferenceKey(workspaceIdentity, "filterMode"), filterMode);
    } catch {
      // Keep the current mode in memory when browser storage is unavailable.
    }
  }, [filterMode, loadedPreferenceIdentity, workspaceIdentity]);

  const loadEventSchedule = () => {
    window.location.assign("/discovery?schedule=1");
  };

  const clearEventSchedule = () => {
    void clearSchedule().catch(() => setScheduleActionMessage("Could not clear your schedule. Try again."));
  };

  const updateFilterMode = (nextMode: FilterMatchMode) => {
    setFilterMode(nextMode);
  };

  useEffect(() => {
    const defaultMarketRequest = buildMarketViewRequest(DEFAULT_FILTERS, "and").toString();
    seedEventPage<MarketViewPageData>(defaultMarketRequest, initialPage);

    if (initialPage.events?.length) {
      (["and", "or"] as const).forEach((mode) => {
        const discoveryRequest = new URLSearchParams();
        discoveryRequest.set("limit", "20");
        discoveryRequest.set("dateRange", "all");
        discoveryRequest.set("filterMode", mode);
        discoveryRequest.set("sort", "soonest");
        seedEventPage(discoveryRequest.toString(), {
          ...initialPage,
          events: initialPage.events?.slice(0, 20) || [],
          nextCursor: initialPage.total > 20 ? discoveryCursor(20) : null,
        });
      });
    }
  }, [initialPage]);

  useEffect(() => {
    let active = true;
    const params = buildMarketViewRequest(filters, filterMode);
    const requestKey = params.toString();
    const cachedPage = getCachedEventPage<MarketViewPageData>(requestKey);
    if (cachedPage) {
      setMarketPage(cachedPage);
      setIsFiltering(false);
      return;
    }

    setIsFiltering(true);
    getOrFetchEventPage<MarketViewPageData>(requestKey, async () => {
      const response = await fetch(`/api/events?${requestKey}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load Market Intel filters.");
      return response.json() as Promise<MarketViewPageData>;
    })
      .then((next) => {
        if (!active) return;
        setMarketPage(next);
        setSelectedHotWeekIndex(0);
        setSelectedClusterIndex(0);
      })
      .catch(() => {
        if (!active) return;
        setMarketPage(initialPage);
      })
      .finally(() => {
        if (active) setIsFiltering(false);
      });
    return () => {
      active = false;
    };
  }, [filterMode, filters, initialPage]);

  const isHotSignal = signalTab === "hotWeeks";
  const activeForecastMode = forecastModes[signalTab];
  const filterOptions = marketPage.filterOptions || initialPage.filterOptions;
  const hasActiveFilters = !isDefaultFilters(filters);
  const [calendarViewId, setCalendarView] = useLoadedCalendarView(
    savedViews, filters, filterMode, viewScope === "filtered" || !hasActiveFilters,
  );
  const openMarketCalendar = (platform: "google" | "apple" | "outlook") => {
    const params = viewScope === "filtered" ? buildMarketCalendarParams(filters, filterMode) : new URLSearchParams();
    params.set("name", "Capital Conference Calendar - Market Intel");
    void openCalendarSubscription(platform, params, calendarViewId);
  };
  const displayPage = viewScope === "filtered" ? marketPage : initialPage;
  const displayAggregates = displayPage.aggregates;
  const displayAnalytics = displayPage.marketAnalytics;
  const displayIntelligence = displayPage.marketViewIntelligence || {};
  const internalIntelligence = displayIntelligence.internalIntelligence || {};
  const intelligenceReadByTitle = new Map(
    ((internalIntelligence.eventReads || []) as any[]).map((read) => [read.title, read])
  );
  const marketWindowReadByWeek = new Map(
    ((internalIntelligence.marketWindowReads || []) as any[]).map((read) => [read.weekStart, read.intelligenceRead])
  );
  const clusterRows = (displayIntelligence.clusterAlerts?.top || displayIntelligence.clusterWeeks?.top || []) as any[];
  const liveClusters = clusterRows.slice(0, 5).map((row) => {
    const clusterEvents = (row.eventDetails || row.events || []).map((event: any) => typeof event === "string" ? { title: event } : event).filter((event: ForecastEvent) => event?.title);
    const eventTitles = clusterEvents.map((event: ForecastEvent) => event.title);
    const eventDates = clusterEvents.map((event: ForecastEvent) => event.startDate).filter(Boolean).sort();
    const cities = row.citiesIncluded || [row.city && row.state ? `${row.city}, ${row.state}` : row.anchorCity].filter(Boolean);
    const eventCount = row.eventCount || eventTitles.length || 0;
    const eventCharacter = row.topEventCharacter || "Not classified";
    const sector = row.dominantSector || "Not classified";
    const differentiatedSignals = [eventCharacter, sector, ...(row.sharedSignals || [])]
      .filter((signal) => signal && signal !== "Not classified" && !/regional surge|generalist|institutional investors/i.test(signal));
    const keySignals = Array.from(new Set(differentiatedSignals));
    const geography = cities.length > 1 ? `across ${cities.slice(0, 3).join(", ")}` : `in ${row.metroMarket || row.anchorCity || "the selected metro"}`;
    const details = [
      `${eventCount} upcoming conference${eventCount === 1 ? " is" : "s are"} grouped ${geography} during the same date window.`,
      eventCharacter !== "Not classified" || sector !== "Not classified"
        ? `The shared activity is led by ${[eventCharacter !== "Not classified" ? eventCharacter : "", sector !== "Not classified" ? sector : ""].filter(Boolean).join(" and ")}.`
        : "The events share metro and date proximity within the current view.",
    ].join(" ");
    const comparableRationale = [
      "Shared metro and overlapping timing",
      eventCharacter !== "Not classified" ? `${eventCharacter.toLowerCase()} character` : "",
      sector !== "Not classified" ? `${sector.toLowerCase()} exposure` : "",
    ].filter(Boolean).join(", ") + ".";
    return {
      comparableRead: eventTitles.map((title: string) => intelligenceReadByTitle.get(title)).find(Boolean),
      metro: row.metroMarket || row.anchorCity || "Unspecified metro",
      events: `${eventCount} event${eventCount === 1 ? "" : "s"}`,
      cityCount: row.cityCount || cities.length,
      type: clusterLabel(row.clusterType || "Metro Planning Cluster"),
      window: row.dateWindow || "",
      startDate: row.startDate || eventDates[0] || "",
      endDate: row.endDate || eventDates[eventDates.length - 1] || "",
      eventCharacter,
      keySignals,
      signals: keySignals.join(" · "),
      sector,
      focus: row.dominantMarketFocus || "Not classified",
      summary: comparableRationale,
      detail: details,
      cities: cities.join(" · "),
      eventDetails: clusterEvents as ForecastEvent[],
      supportingContext: comparableRationale,
    };
  });
  const activeCluster = liveClusters[selectedClusterIndex] ?? liveClusters[0];
  const liveHotWeeks = useMemo<HotWeek[]>(() => {
    const rankedWeeks = (displayIntelligence.hotWeeks?.top || []) as any[];
    if (rankedWeeks.length) {
      return rankedWeeks.slice(0, 5).map((row) => ({
        weekStart: row.weekStart,
        weekEnd: row.weekEnd,
        label: formatWeekLabel(row.weekStart, row.weekEnd),
        count: row.totalEvents || 0,
        cityCount: row.cityCount || 0,
        topCities: row.topCities || [row.topCity].filter(Boolean),
        eventCharacter: row.topEventCharacter || "Not classified",
        publicCompanySector: row.topPublicCompanySector || row.topSector || "Not classified",
        focus: row.topEventCharacter || "Classified activity",
        signal: row.topPublicCompanySector || row.topSector || "Classified activity",
        summary: `Top cities: ${(row.topCities || [row.topCity].filter(Boolean)).slice(0, 3).join(", ") || "not available"}.`,
        detail: row.planningInterpretation || `${row.totalEvents || 0} tracked events are concentrated in this planning week.`,
        supportingContext: row.topMarketFocus ? `Market focus context: ${row.topMarketFocus}.` : "This week is ranked by event volume and differentiated access, character, and industry signals.",
      }));
    }
    return (displayAnalytics.weekCounts || [])
      .filter((row) => row.count > 0)
      .slice()
      .sort((a, b) => b.count - a.count || a.weekStart.localeCompare(b.weekStart))
      .slice(0, 5)
      .map((row) => {
        const weekEnd = addDays(row.weekStart, 6);
        const insight = displayAnalytics.weekInsights?.[row.weekStart];
        const topCity = insight?.topCity && insight.topCity !== "N/A" ? insight.topCity : "the current view";
        const focus = insight?.topFocus || insight?.topAudience || "Classified activity";
        return {
          weekStart: row.weekStart,
          weekEnd,
          label: formatWeekLabel(row.weekStart, weekEnd),
          count: row.count,
          cityCount: insight?.topCities?.length || (topCity === "the current view" ? 0 : 1),
          topCities: insight?.topCities || (topCity === "the current view" ? [] : [topCity]),
          eventCharacter: insight?.topIssuerParticipation || "Not classified",
          publicCompanySector: insight?.topFocus || "Not classified",
          focus,
          signal: insight?.topIssuerParticipation || "Active conference week",
          summary: insight?.actionLine || `${row.count} conference${row.count === 1 ? "" : "s"} are scheduled this week.`,
          detail: `${row.count} conference${row.count === 1 ? " is" : "s are"} scheduled during this week, with activity led by ${topCity}.`,
          supportingContext: marketWindowReadByWeek.get(row.weekStart) || (insight?.topFocus ? `Top market focus: ${insight.topFocus}.` : "This view is based on the current Market Intel filters."),
        };
      });
  }, [displayAnalytics, displayIntelligence.hotWeeks, internalIntelligence.marketWindowReads]);
  const activeHotWeek = liveHotWeeks[selectedHotWeekIndex] ?? liveHotWeeks[0];

  useEffect(() => {
    if (selectedHotWeekIndex >= liveHotWeeks.length) setSelectedHotWeekIndex(0);
  }, [liveHotWeeks.length, selectedHotWeekIndex]);

  useEffect(() => {
    if (selectedClusterIndex >= liveClusters.length) setSelectedClusterIndex(0);
  }, [liveClusters.length, selectedClusterIndex]);

  useEffect(() => {
    if (!activeHotWeek) {
      setHotWeekEvents([]);
      return;
    }
    let active = true;
    const scopedFilters = viewScope === "filtered" ? filters : DEFAULT_FILTERS;
    const params = buildMarketViewRequest(scopedFilters, filterMode, false);
    params.set("fromDate", activeHotWeek.weekStart);
    params.set("toDate", activeHotWeek.weekEnd);
    params.set("limit", "4");
    setIsLoadingHotWeekEvents(true);
    fetch(`/api/events?${params.toString()}`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load hot week events.");
        return response.json() as Promise<{ events?: HotWeekEvent[] }>;
      })
      .then((page) => {
        if (active) setHotWeekEvents(page.events || []);
      })
      .catch(() => {
        if (active) setHotWeekEvents([]);
      })
      .finally(() => {
        if (active) setIsLoadingHotWeekEvents(false);
      });
    return () => {
      active = false;
    };
  }, [activeHotWeek?.weekEnd, activeHotWeek?.weekStart, filterMode, filters, hasActiveFilters, viewScope]);

  const topMetro = displayAnalytics.cityCounts?.[0];
  const topFocus = displayAnalytics.focusCounts?.[0];
  const liveKpis = [
    ["Upcoming Conference Index", formatNumber(displayAggregates.events), "Upcoming conferences"],
    ["Issuer Access", formatNumber(displayAggregates.issuerAccess), "Classified signals"],
    ["Investor-Heavy", formatNumber(displayAggregates.investorHeavy), "Audience signal"],
    ["Peak Week", displayAggregates.highestActivityWeek?.label || "—", displayAggregates.highestActivityWeek ? `${displayAggregates.highestActivityWeek.count} events` : "No dated events"],
    ["Top Metro", topMetro?.[0] || "—", topMetro ? `${topMetro[1]} events` : "No metro signal"],
    ["Top Focus", topFocus?.[0] || displayAggregates.leadingSector?.label || "—", topFocus ? `${topFocus[1]} events` : "No focus signal"],
  ];
  const sectorRows = pctRows(displayAnalytics.sectorCounts || displayAnalytics.themeCounts, 5);
  const focusRows = pctRows(displayAnalytics.focusCounts, 5);
  const characterRows = pctRows(displayAnalytics.eventCharacterCounts, 5);
  const accessRows = pctRows(displayAnalytics.issuerParticipationCounts, 5);
  const metroLeaderboard = (displayAnalytics.cityCounts || []).slice(0, 5).map(([label, count]) => ({ label, count }));
  const organizerLeaderboard = (displayAnalytics.organizerCounts || []).slice(0, 5).map(([label, count]) => ({ label, count }));
  const leaderboardWindowKey = String(leaderboardWindowDays) as "30" | "60" | "90";
  const selectedLeaderboardWindow = displayAnalytics.leaderboardWindows?.[leaderboardWindowKey];
  const leaderboardSource = selectedLeaderboardWindow || {
    total: displayAggregates.events,
    startDate: "",
    endDate: "",
    cityCounts: displayAnalytics.cityCounts || [],
    organizerCounts: displayAnalytics.organizerCounts || [],
    sectorCounts: displayAnalytics.sectorCounts || displayAnalytics.themeCounts || [],
    focusCounts: displayAnalytics.focusCounts || [],
    eventCharacterCounts: displayAnalytics.eventCharacterCounts || [],
    issuerParticipationCounts: displayAnalytics.issuerParticipationCounts || [],
    leaderboardContext: displayAnalytics.leaderboardContext || {},
  };
  const leaderboardMetroRows = (leaderboardSource.cityCounts || []).slice(0, 5).map(([label, count]) => ({ label, count }));
  const leaderboardOrganizerRows = (leaderboardSource.organizerCounts || []).slice(0, 5).map(([label, count]) => ({ label, count }));
  const leaderboardSectorRows = pctRows(leaderboardSource.sectorCounts, 5);
  const leaderboardFocusRows = pctRows(leaderboardSource.focusCounts, 5);
  const leaderboardCharacterRows = pctRows(leaderboardSource.eventCharacterCounts, 5);
  const leaderboardAccessRows = pctRows(leaderboardSource.issuerParticipationCounts, 5);
  const leaderboardVisibleFocusRows = leaderboardFocusRows.filter((row) => !/institutional investors/i.test(row.label));
  const focusLeaderboard = focusRows.filter((row) => !/institutional investors/i.test(row.label));
  const visibleFocusRows = focusLeaderboard.length ? focusLeaderboard : focusRows;
  const compositionRows = (rows: [string, number][] | undefined) => (rows || [])
    .filter(([label, count]) => Boolean(label) && count > 0)
    .slice(0, 5)
    .map(([label, count]) => ({
      label,
      count,
      share: displayAggregates.events ? Math.round((count / displayAggregates.events) * 100) : 0,
    }));
  const defaultCoverage: AnalyticalFieldCoverage = { universeCount: displayAggregates.events, populatedCount: 0, coveragePct: 0 };
  const compositionCoverage: Partial<NonNullable<MarketAnalytics["fieldCoverage"]>> = displayAnalytics.fieldCoverage || {};
  const compositionCards = [
    { title: "Event Features Mix", rows: compositionRows(displayAnalytics.eventFeaturesCounts), tone: "indigo" as const, coverage: compositionCoverage.eventFeatures || defaultCoverage, coverageLabel: "Event Feature coverage", shareLabel: "Share of events tagged" },
    { title: "Company Participant Mix", rows: compositionRows(displayAnalytics.companyParticipantsCounts), tone: "blue" as const, coverage: compositionCoverage.companyParticipants || defaultCoverage, coverageLabel: "Participant coverage", shareLabel: "Share of events tagged" },
    { title: "Industry Mix", rows: compositionRows(displayAnalytics.industryCounts), tone: "blue" as const, coverage: compositionCoverage.industry || defaultCoverage, coverageLabel: "Industry coverage", shareLabel: "Share of events tagged" },
    { title: "Investment Focus Mix", rows: compositionRows(displayAnalytics.investmentFocusCounts), tone: "indigo" as const, coverage: compositionCoverage.investmentFocus || defaultCoverage, coverageLabel: "Investment Focus coverage", shareLabel: "Share of events tagged" },
    { title: "Regional Mix", rows: compositionRows(displayAnalytics.regionCounts), tone: "blue" as const, coverage: compositionCoverage.region || defaultCoverage, coverageLabel: "Regional coverage", shareLabel: "Share of upcoming events" },
  ];
  const leaderboardContext = leaderboardSource.leaderboardContext || {};
  const leaderboardCards = [
    { title: "Top Metros", rows: leaderboardMetroRows, empty: "No metro activity in this window." },
    { title: "Top Organizers", rows: leaderboardOrganizerRows, empty: "No organizer activity in this window." },
    { title: "Top Event Features", rows: leaderboardCharacterRows, empty: "No event-feature activity in this window." },
    { title: "Top Industries", rows: leaderboardSectorRows, empty: "No industry activity in this window." },
    { title: "Top Investment Focuses", rows: (leaderboardVisibleFocusRows.length ? leaderboardVisibleFocusRows : leaderboardFocusRows), empty: "No investment-focus activity in this window." },
    { title: "Top Company Participant Profiles", rows: leaderboardAccessRows.map((row) => ({ ...row, label: displayAccessLabel(row.label) })), empty: "No company-participant activity in this window." },
  ];
  const roadmapCards = [
    ["Comparable Conference Sets", "Identify events with overlapping industry exposure, audience profile, issuer access, market focus, and event character.", "Coming Soon"],
    ["Industry Momentum", "Track industries and capital markets themes gaining conference density across upcoming planning windows.", "In Data Expansion"],
    ["Access Signal Scoring", "Separate issuer-access, investor-heavy, presentation-driven, meeting-oriented, and content-led events with more precise scoring.", "In Classification Buildout"],
    ["Organizer Intelligence", "Compare organizer activity, coverage patterns, event positioning, and concentration across the conference landscape.", "Coming Soon"],
    ["Market Windows", "Detect periods where industry, access, investor, and event-character signals concentrate across upcoming conferences.", "In Data Expansion"],
    ["Conference Relevance Scoring", "Explain why a conference may matter using industry exposure, audience profile, issuer participation, and comparable events.", "In Classification Buildout"],
  ] as const;
  const monthMovement = displayPage.rollingMarketMovement || displayAnalytics.monthMovement || { windows: [], sectorMovers: [], characterMovers: [], accessMovers: [] };
  const movementWindows = monthMovement.windows.slice(0, 4);
  const rollingVolumeMax = Math.max(...movementWindows.map((row) => row.count), 1);
  const sectorMovementRows = monthMovement.sectorMovers || [];
  const characterMovementRows = monthMovement.characterMovers || [];
  const accessMovementRows = monthMovement.accessMovers || [];
  const moverGroups = [
    ["Industry Movers", sectorMovementRows],
    ["Event Feature Movers", characterMovementRows],
    ["Company Participant Movers", accessMovementRows],
  ] as const;
  const mom = displayIntelligence.monthOverMonth || {};
  const notableSignals = [
    mom.readout,
    mom.forwardPipeline?.interpretation,
    mom.signalMixShift?.issuerAccess?.interpretation,
    ...((internalIntelligence.notableSignals || []) as string[]),
  ].filter(Boolean).slice(0, 3);
  const signalChanges = internalIntelligence.signalChanges;
  const accessRead = internalIntelligence.accessRead as string | null | undefined;
  const sectorMomentum = (mom.sectorMomentum || []).filter((row: any) => row.currentCount > 0).slice(0, 5);
  const metroMomentum = (mom.metroMomentum || []).filter((row: any) => row.currentCount > 0).slice(0, 5);
  const organizerMovement = (mom.organizerMomentum || []).filter((row: any) => row.currentCount > 0).slice(0, 5);
  const organizerRows = (displayIntelligence.organizerLeagueTables?.overallVolume || []).slice(0, 6);
  const metroRows = (displayIntelligence.geographyClusters?.topCitiesByTotalEvents || []).slice(0, 6);
  const localSelection = filters.cities[0] || filters.state[0] || filters.region[0] || "";
  const localRows = localSelection
    ? metroRows.filter((row: any) => [row.city, row.state].filter(Boolean).join(", ") === localSelection || row.state === localSelection || filters.region.includes(localSelection)).slice(0, 3)
    : [];
  const quickFeedRows = [
    ["Investor Conferences", String(displayAggregates.quickFeeds.investorConferences), "#3b82f6", "investor", () => setFilters({ ...DEFAULT_FILTERS, conferenceType: filterOptions.conferenceTypes.filter((value) => /investor/i.test(value)).slice(0, 1) })],
    ["Healthcare", String(displayAggregates.quickFeeds.healthcareConferences), "#14b8a6", "health", () => setFilters({ ...DEFAULT_FILTERS, sectorThemes: filterOptions.themes.filter((value) => /health/i.test(value)).slice(0, 1) })],
    ["Private Markets", String(displayAggregates.quickFeeds.privateMarkets), "#7c3aed", "private", () => setFilters({ ...DEFAULT_FILTERS, marketFocus: filterOptions.marketFocuses.filter((value) => /private/i.test(value)).slice(0, 1) })],
    ["Canada Events", String(displayAggregates.quickFeeds.canadaEvents), "#dc2626", "canada", () => setFilters({ ...DEFAULT_FILTERS, country: ["Canada"] })],
    ["Next 30 Days", String(displayAggregates.quickFeeds.upcoming30), "#2563eb", "next30", () => setFilters({ ...DEFAULT_FILTERS, dateRange: "next30" })],
    ["Hot Weeks", String(displayAggregates.quickFeeds.hotWeeks), "#f97316", "next60", () => setFilters({ ...DEFAULT_FILTERS, dateRange: "next60" })],
  ] as const;

  const toggleFilterValue = (key: MultiFilterKey, value: string) => {
    if (!value) return;
    setViewScope("filtered");
    setFilters((previous) => ({
      ...previous,
      [key]: previous[key].includes(value)
        ? previous[key].filter((item) => item !== value)
        : [...previous[key], value],
    }));
  };

  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setViewScope("full");
  };

  const saveCurrentView = async () => {
    const name = window.prompt("Filter Set Name", `Filter Set ${savedViews.length + 1}`);
    if (name === null) return;
    try {
      setViewActionMessage("");
      const scopedFilters = viewScope === "filtered" ? filters : DEFAULT_FILTERS;
      const id = await createSavedView({ name, source: "market-view", filters: scopedFilters, filterMode, searchQuery: "", fromDate: "", toDate: "", eventCount: displayPage.aggregates.events });
      if (id) setViewActionMessage("Filter set saved to your account.");
    } catch (error) {
      setViewActionMessage(error instanceof Error ? error.message : "Could not save this filter set. Try again.");
    }
  };

  const loadSavedView = (viewId: string) => {
    const view = savedViews.find((item) => item.id === viewId);
    if (!view) return;
    if (view.source === "discovery") {
      window.location.assign(savedViewHref(view));
      return;
    }
    setCalendarView(view);
    setFilters(view.filters);
    setFilterMode(view.filterMode);
    setViewScope(isDefaultFilters(view.filters) ? "full" : "filtered");
  };

  const renameCurrentView = async (viewId: string) => {
    const view = savedViews.find((item) => item.id === viewId);
    if (!view) return;
    const name = window.prompt("Filter Set Name", view.name);
    if (name === null) return;
    try {
      setViewActionMessage("");
      if (await renameSavedView(viewId, name)) setViewActionMessage("Filter set renamed.");
    } catch (error) {
      setViewActionMessage(error instanceof Error ? error.message : "Could not rename this filter set. Try again.");
    }
  };

  const removeCurrentView = async (viewId: string) => {
    const view = savedViews.find((item) => item.id === viewId);
    if (!view) return;
    try {
      setViewActionMessage("");
      await deleteSavedView(viewId);
    } catch (error) {
      setViewActionMessage(error instanceof Error ? error.message : "Could not delete this filter set. Try again.");
    }
  };

  useEffect(() => {
    if (viewsStatus !== "ready" || !loadedPreferenceIdentity) return;
    const params = new URLSearchParams(window.location.search);
    const viewId = params.get("savedView");
    if (!viewId) return;
    const view = savedViews.find((item) => item.id === viewId);
    if (!view) {
      const timer = window.setTimeout(() => setViewActionMessage("Filter set not found in this account."), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      params.delete("savedView");
      window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
      if (view.source === "discovery") {
        window.location.assign(savedViewHref(view));
        return;
      }
      setCalendarView(view);
      setFilters(view.filters);
      setFilterMode(view.filterMode);
      setViewScope(isDefaultFilters(view.filters) ? "full" : "filtered");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadedPreferenceIdentity, savedViews, viewsStatus, setCalendarView]);

  return (
    <div className="v3-page">
      <style jsx>{`
        .v3-page { height: 100%; overflow: hidden; background: #061421; color: #e6f0fb; font-family: var(--font-body), Arial, sans-serif; }
        .v3-main { overflow: auto; display: grid; gap: 9px; max-width: 1320px; width: 100%; justify-self: center; }
        .v3-brand small, .v3-eyebrow { font-size: 9px; font-weight: 900; letter-spacing: .16em; text-transform: uppercase; color: #38bdf8; }
        .v3-brand strong { font-size: 15px; line-height: 1.1; }
        .v3-panel { background: linear-gradient(180deg,rgba(10,27,44,.96),rgba(7,20,34,.96)); border: 1px solid rgba(94,139,184,.28); border-radius: 8px; padding: 12px; box-shadow: 0 18px 40px rgba(0,0,0,.22); }
        .v3-readout { position: relative; display: grid; align-items: start; min-height: 280px; height: max-content; padding: 24px 34px 26px; border: 1px solid rgba(213,226,240,.08); border-radius: 22px; background: radial-gradient(circle at 80% 18%,rgba(51,112,160,.26),transparent 36%), linear-gradient(132deg,#030b16 0%,#06182a 43%,#08111f 100%); box-shadow: inset 0 1px 0 rgba(245,250,255,.16), inset 0 -1px 0 rgba(112,146,180,.1), 0 24px 54px rgba(0,0,0,.34), 0 0 48px rgba(144,178,211,.13); }
        .v3-readout:before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: radial-gradient(circle at 78% 40%,rgba(177,216,245,.24),transparent 3%,transparent 4%), radial-gradient(circle at 88% 20%,rgba(177,216,245,.2),transparent 2.5%,transparent 4%), radial-gradient(circle at 70% 24%,rgba(177,216,245,.18),transparent 2%,transparent 4%), radial-gradient(circle at 91% 55%,rgba(177,216,245,.16),transparent 2.5%,transparent 4%), radial-gradient(circle at 63% 58%,rgba(177,216,245,.14),transparent 2%,transparent 4%), radial-gradient(ellipse at 82% 40%,rgba(103,164,211,.28),transparent 43%), linear-gradient(105deg,rgba(255,255,255,.05),transparent 38%); pointer-events: none; }
        .v3-readout:after { content: ""; position: absolute; inset: 0; border-radius: inherit; opacity: .48; pointer-events: none; background-image: radial-gradient(circle,rgba(207,229,248,.5) 0 1px,transparent 1.5px), linear-gradient(118deg,transparent 0 52%,rgba(166,207,238,.2) 52.2%,transparent 52.8%), linear-gradient(146deg,transparent 0 60%,rgba(166,207,238,.16) 60.2%,transparent 60.8%), linear-gradient(24deg,transparent 0 68%,rgba(166,207,238,.15) 68.2%,transparent 68.8%), radial-gradient(ellipse at 84% 42%,transparent 0 32%,rgba(178,215,241,.22) 32.4%,transparent 33.2%,transparent 42%,rgba(178,215,241,.12) 42.4%,transparent 43.2%); background-size: 36px 36px, 100% 100%, 100% 100%, 100% 100%, 100% 100%; background-position: right center; mask-image: linear-gradient(90deg,transparent 0%,rgba(0,0,0,.08) 36%,rgba(0,0,0,.82) 58%,#000 100%); }
        .v3-readout > * { position: relative; }
        .v3-readout .v3-eyebrow { color: #7dd3fc; font-size: 10px; letter-spacing: .2em; text-shadow: 0 0 18px rgba(56,189,248,.28); }
        .v3-readout h1 { color: #ffffff; font-size: 40px; line-height: .98; font-weight: 950; letter-spacing: 0; text-shadow: 0 18px 32px rgba(0,0,0,.28); }
        h1 { margin: 0; font-size: 29px; line-height: 1.04; letter-spacing: 0; color: #f8fbff; }
        h2 { margin: 0; font-size: 17px; line-height: 1.12; color: #f8fbff; }
        h3 { margin: 0; font-size: 13px; line-height: 1.2; color: #eaf2fb; }
        p { margin: 0; color: #aebfd2; font-size: 12px; line-height: 1.42; }
        .v3-subtitle { max-width: 760px; color: #b8dcff; font-size: 14px; line-height: 1.35; }
        .v3-hero-copy { display: grid; gap: 14px; max-width: 820px; }
        .v3-hero-primary { max-width: 800px; color: #d8ecff; font-size: 17px; line-height: 1.45; font-weight: 700; }
        .v3-hero-body { max-width: 770px; color: #b7c8db; font-size: 13.5px; line-height: 1.68; }
        .v3-metrics { display: grid; gap: 0; border: 1px solid rgba(96,165,250,.2); border-radius: 8px; overflow: hidden; background: rgba(5,15,27,.52); }
        .v3-metric { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 10px; padding: 8px 10px; border-bottom: 1px solid rgba(96,165,250,.14); }
        .v3-metric span { color: #8fb3d4; font-size: 9px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; }
        .v3-metric strong { color: #f8fbff; font-size: 12px; }
        .v3-metric small { color: #7290ad; font-size: 10px; text-align: right; }
        .v3-kpi-strip { display: grid; grid-template-columns: minmax(120px,1fr) 132px minmax(460px,640px); gap: 10px; align-items: stretch; }
        .v3-kpi-reserve { min-width: 0; }
        .v3-view-toggle { display: grid; grid-template-rows: repeat(2,minmax(0,1fr)); gap: 6px; }
        .v3-view-toggle button { min-height: 42px; border-radius: 9px; border: 1px solid rgba(88,132,180,.26); background: rgba(5,16,29,.92); color: #a9bdd2; font-size: 12px; font-weight: 800; cursor: pointer; }
        .v3-view-toggle button.is-active { background: linear-gradient(180deg,rgba(37,99,235,.95),rgba(29,78,216,.88)); border-color: rgba(147,197,253,.42); color: #f8fbff; box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 0 18px rgba(37,99,235,.22); }
        .v3-kpi-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 0; border-radius: 10px; overflow: hidden; background: linear-gradient(180deg,rgba(8,24,39,.34),rgba(5,17,30,.2)); }
        .v3-kpi { min-height: 40px; padding: 6px 12px; border-radius: 0; border: 0; background: transparent; display: grid; align-content: center; gap: 2px; position: relative; }
        .v3-kpi:not(:nth-child(3n + 1)) { border-left: 1px solid rgba(125,211,252,.32); box-shadow: inset 1px 0 10px rgba(56,189,248,.16); }
        .v3-kpi:nth-child(n + 4) { border-top: 1px solid rgba(125,211,252,.24); box-shadow: inset 0 1px 10px rgba(56,189,248,.12); }
        .v3-kpi:nth-child(n + 4):not(:nth-child(3n + 1)) { box-shadow: inset 1px 0 10px rgba(56,189,248,.16), inset 0 1px 10px rgba(56,189,248,.12); }
        .v3-kpi span { color: var(--kpi-accent,#cbd5e1); font-size: 9px; text-transform: uppercase; letter-spacing: .1em; font-weight: 900; }
        .v3-kpi strong { color: #f7fbff; font-size: 14px; line-height: 1.05; }
        .v3-kpi small { color: #7892ad; font-size: 9.5px; line-height: 1.1; }
        .v3-signal-forecast { position: relative; z-index: 1; overflow: hidden; display: grid; grid-template-rows: auto minmax(0,1fr); height: 620px; min-height: 0; padding: 0; border-radius: 10px; border: 1px solid rgba(121,158,197,.26); background: linear-gradient(180deg,rgba(8,24,40,.98),rgba(5,17,30,.98)); box-shadow: 0 18px 42px rgba(0,0,0,.26), inset 0 1px 0 rgba(255,255,255,.05); }
        .v3-signal-forecast.hot { border-color: rgba(245,158,11,.4); box-shadow: 0 0 0 1px rgba(245,158,11,.08), 0 18px 42px rgba(0,0,0,.26); }
        .v3-signal-forecast.cluster { border-color: rgba(248,113,113,.46); box-shadow: 0 0 0 1px rgba(248,113,113,.1), 0 18px 42px rgba(0,0,0,.26); }
        .v3-signal-head { padding: 13px 14px; display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 14px; align-items: center; border-bottom: 1px solid rgba(125,162,199,.2); }
        .v3-signal-titleline { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .v3-signal-icon { width: 28px; height: 28px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; color: #f8fbff; font-size: 17px; font-weight: 900; }
        .hot .v3-signal-icon { background: rgba(245,158,11,.18); color: #fbbf24; }
        .cluster .v3-signal-icon { background: rgba(220,38,38,.18); color: #fca5a5; }
        .v3-signal-head h2 { font-size: 18px; letter-spacing: .08em; text-transform: uppercase; }
        .v3-signal-head p { margin-top: 7px; max-width: 760px; color: #c4d6e8; font-size: 13px; line-height: 1.42; }
        .v3-signal-tabs { display: inline-flex; gap: 8px; align-items: center; justify-content: flex-end; }
        .v3-signal-tabs button { min-height: 40px; border: 1px solid rgba(125,162,199,.3); border-radius: 10px; padding: 0 16px; background: rgba(9,27,45,.86); color: #d2deea; font-size: 12px; font-weight: 950; cursor: pointer; box-shadow: 0 8px 20px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.04); }
        .v3-signal-tabs button.is-active.hot { background: linear-gradient(180deg,rgba(245,158,11,.28),rgba(126,62,8,.34)); color: #fff7ed; border-color: rgba(245,158,11,.58); box-shadow: inset 0 0 0 1px rgba(245,158,11,.22), 0 0 20px rgba(245,158,11,.18); }
        .v3-signal-tabs button.is-active.cluster { background: linear-gradient(180deg,rgba(220,38,38,.3),rgba(127,29,29,.36)); color: #fff1f2; border-color: rgba(248,113,113,.62); box-shadow: inset 0 0 0 1px rgba(248,113,113,.18), 0 0 20px rgba(220,38,38,.2); }
        .v3-signal-body { display: grid; grid-template-columns: minmax(320px,.92fr) minmax(360px,1.08fr); gap: 0; min-height: 0; background: rgba(3,12,23,.18); }
        .v3-signal-list { min-height: 0; border-right: 1px solid rgba(125,162,199,.2); overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; }
        .v3-signal-item { width: 100%; border: 0; border-left: 3px solid transparent; border-bottom: 1px solid rgba(117,153,190,.16); background: transparent; color: #dbeafe; text-align: left; padding: 8px 12px 8px 9px; display: grid; grid-template-columns: 30px minmax(0,1fr); gap: 9px; cursor: pointer; }
        .v3-signal-item.is-active { background: linear-gradient(90deg,rgba(245,158,11,.2),rgba(14,165,233,.07)); border-left-color: #f59e0b; box-shadow: inset 0 0 0 1px rgba(245,158,11,.1); }
        .cluster .v3-signal-item.is-active { background: linear-gradient(90deg,rgba(220,38,38,.22),rgba(248,113,113,.08)); border-left-color: #f87171; box-shadow: inset 0 0 0 1px rgba(248,113,113,.12); }
        .v3-rank { width: 24px; height: 24px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 900; background: rgba(15,35,56,.9); border: 1px solid rgba(125,162,199,.2); color: #dbeafe; }
        .hot .v3-signal-item.is-active .v3-rank { background: rgba(245,158,11,.22); border-color: rgba(245,158,11,.42); color: #fbbf24; }
        .cluster .v3-signal-item.is-active .v3-rank { background: rgba(220,38,38,.24); border-color: rgba(248,113,113,.44); color: #fecaca; }
        .v3-signal-item strong { display: block; overflow: hidden; color: #f8fbff; font-size: 14px; line-height: 1.15; text-overflow: ellipsis; white-space: nowrap; }
        .v3-signal-meta { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 5px; color: #91a8bf; font-size: 10.5px; font-weight: 750; }
        .v3-signal-meta span { border: 1px solid rgba(125,162,199,.18); background: rgba(4,15,27,.48); border-radius: 999px; padding: 2px 6px; }
        .v3-hot-tag { color: #fbbf24 !important; border-color: rgba(245,158,11,.34) !important; background: rgba(245,158,11,.12) !important; }
        .v3-signal-reason { display: -webkit-box; margin-top: 4px; overflow: hidden; color: #aebfd2; font-size: 11.5px; line-height: 1.28; -webkit-box-orient: vertical; -webkit-line-clamp: 1; }
        .v3-signal-detail { min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 17px 16px 18px; display: grid; align-content: start; gap: 13px; background: radial-gradient(circle at 92% 12%,rgba(56,189,248,.12),transparent 26%), rgba(4,14,26,.36); }
        .v3-signal-detail h3 { font-size: 13px; font-weight: 850; letter-spacing: .08em; text-transform: uppercase; color: #a9c1d8; }
        .v3-detail-summary { color: #d9e8f7; font-size: 13.5px; line-height: 1.55; font-weight: 650; overflow-wrap: anywhere; }
        .v3-detail-supporting { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
        .v3-feature-list { display: grid; gap: 7px; color: #c7d6e7; font-size: 12px; line-height: 1.35; }
        .v3-feature-list div { display: grid; grid-template-columns: 5px minmax(0,1fr); column-gap: 8px; row-gap: 2px; }
        .v3-feature-list div > span { grid-column: 2; display: block; color: #94aeca; font-size: 11px; overflow-wrap: anywhere; }
        .v3-feature-list div > strong { grid-column: 2; display: block; color: #e6f0fb; overflow-wrap: anywhere; }
        .v3-feature-list div:before { content: ""; grid-row: 1 / span 2; width: 5px; height: 5px; margin-top: 6px; border-radius: 999px; background: #38bdf8; }
        .hot .v3-feature-list div:before { background: #f59e0b; }
        .cluster .v3-feature-list div:before { background: #ef4444; }
        .v3-detail-label { color: #7dd3fc; font-size: 9.5px; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; }
        .hot .v3-detail-label { color: #fbbf24; }
        .cluster .v3-detail-label { color: #fca5a5; }
        .v3-metric-row { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); border: 1px solid rgba(125,162,199,.18); border-radius: 9px; overflow: hidden; }
        .v3-metric-cell { min-width: 0; padding: 8px 9px; display: grid; gap: 3px; background: rgba(7,23,39,.55); border-left: 1px solid rgba(125,162,199,.16); border-top: 1px solid rgba(125,162,199,.16); }
        .v3-metric-cell:nth-child(-n + 2) { border-top: 0; }
        .v3-metric-cell:nth-child(2n + 1) { border-left: 0; }
        .v3-metric-cell:first-child { border-left: 0; }
        .v3-metric-cell span { color: #91a8bf; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: .08em; }
        .v3-metric-cell strong { min-width: 0; overflow-wrap: anywhere; color: #f8fbff; font-size: 12px; line-height: 1.3; }
        .v3-primary-stack { display: grid; gap: 9px; }
        .v3-product { overflow: hidden; padding: 0; border-radius: 8px; }
        .v3-product.hot { border-color: rgba(245,158,11,.48); box-shadow: 0 0 0 1px rgba(245,158,11,.12), 0 18px 42px rgba(0,0,0,.24); }
        .v3-product.cluster { border-color: rgba(139,92,246,.5); box-shadow: 0 0 0 1px rgba(34,211,238,.12), 0 18px 42px rgba(0,0,0,.24); }
        .v3-product-head { padding: 11px 13px 10px; display: grid; gap: 5px; border-bottom: 1px solid rgba(125,162,199,.22); }
        .hot .v3-product-head { background: linear-gradient(90deg,rgba(245,158,11,.14),rgba(14,165,233,.08),transparent); }
        .cluster .v3-product-head { background: linear-gradient(90deg,rgba(139,92,246,.16),rgba(34,211,238,.08),transparent); }
        .v3-product-title { display: grid; gap: 4px; }
        .v3-product-title h2 { color: #f8fbff; font-size: 17px; }
        .v3-helper { color: #8fa6bd; font-size: 11px; line-height: 1.35; }
        .v3-marker { display: inline-flex; align-items: center; gap: 7px; font-size: 10px; font-weight: 900; letter-spacing: .14em; text-transform: uppercase; }
        .hot .v3-marker { color: #fbbf24; }
        .cluster .v3-marker { color: #c4b5fd; }
        .v3-scroll-list { max-height: 318px; overflow: auto; display: grid; gap: 0; }
        .v3-row { padding: 10px 13px; border-bottom: 1px solid rgba(117,153,190,.18); display: grid; gap: 6px; }
        .v3-row-top { display: grid; grid-template-columns: minmax(190px,.55fr) auto minmax(280px,1fr); gap: 12px; align-items: center; }
        .v3-row-title { font-size: 14px; font-weight: 850; color: #f8fbff; }
        .v3-row-count { color: #b7c6d6; font-size: 11px; font-weight: 850; white-space: nowrap; }
        .v3-chipline { display: flex; flex-wrap: wrap; gap: 6px; color: #9db2c9; font-size: 11px; font-weight: 750; }
        .v3-chipline span { border: 1px solid rgba(121,158,197,.2); background: rgba(11,31,51,.68); border-radius: 5px; padding: 3px 6px; }
        .v3-detail { background: rgba(4,13,24,.44); border-top: 1px solid rgba(113,150,188,.18); padding: 9px 10px; display: grid; gap: 7px; border-radius: 6px; }
        .v3-detail-grid { display: grid; grid-template-columns: 112px minmax(0,1fr); gap: 7px 12px; color: #b4c4d5; font-size: 11px; line-height: 1.35; }
        .v3-detail-grid strong { color: #e4edf7; font-size: 11px; letter-spacing: 0; }
        .v3-link { color: #38bdf8; font-size: 11px; font-weight: 850; white-space: nowrap; }
        .v3-inspect { display: grid; gap: 7px; }
        .v3-inspect summary { width: fit-content; color: #38bdf8; font-size: 11px; font-weight: 850; cursor: pointer; list-style: none; }
        .v3-inspect summary::-webkit-details-marker { display: none; }
        .v3-support { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 16px; margin-top: 18px; }
        .v3-support-card { background: linear-gradient(180deg,rgba(9,27,45,.94),rgba(6,19,34,.94)); border: 1px solid rgba(121,158,197,.22); border-radius: 10px; padding: 13px; display: grid; gap: 8px; box-shadow: 0 10px 24px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.04); }
        .v3-muted-row { padding: 7px 0; border-bottom: 1px solid rgba(121,158,197,.16); font-size: 12px; color: #b5c8dc; }
        .v3-analytics { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 14px; }
        .v3-data-card { background: linear-gradient(180deg,rgba(9,27,45,.94),rgba(6,19,34,.94)); border: 1px solid rgba(121,158,197,.22); border-radius: 10px; padding: 13px; display: grid; gap: 10px; }
        .v3-section { margin-top: 22px; display: grid; gap: 12px; }
        .v3-section-head { display: grid; gap: 5px; }
        .v3-section-title-row { display: flex; justify-content: space-between; gap: 12px; align-items: end; }
        .v3-section-head h2 { color: #f5f9ff; font-size: 17px; letter-spacing: .08em; text-transform: uppercase; }
        .v3-section-head p { color: #9eb2c8; font-size: 12px; line-height: 1.45; max-width: 780px; }
        .v3-window-toggle { display: inline-flex; gap: 5px; align-items: center; padding: 3px; border: 1px solid rgba(96,165,250,.18); border-radius: 999px; background: rgba(6,22,38,.72); }
        .v3-window-toggle button { border: 1px solid transparent; border-radius: 999px; background: transparent; color: #93abc4; padding: 5px 9px; font-size: 10px; font-weight: 900; letter-spacing: .08em; cursor: pointer; }
        .v3-window-toggle button.active { border-color: rgba(125,211,252,.36); background: rgba(37,99,235,.62); color: #f5fbff; box-shadow: 0 0 16px rgba(14,165,233,.22), inset 0 1px 0 rgba(255,255,255,.12); }
        .v3-market-tape { display: grid; gap: 12px; padding: 10px 0 0; }
        .v3-tape-delta.hot { color: #2dd4bf; text-shadow: 0 0 16px rgba(45,212,191,.24); }
        .v3-tape-delta.cold { color: #a5b4fc; }
        .v3-movement-line { position: relative; min-height: 142px; padding: 16px 18px 14px; border-block: 1px solid rgba(125,211,252,.16); border-radius: 10px; background: radial-gradient(circle at 48% 48%,rgba(45,212,191,.12),transparent 34%), linear-gradient(90deg,rgba(2,8,18,.3),rgba(14,35,57,.5),rgba(2,8,18,.3)); box-shadow: inset 0 1px 0 rgba(186,230,253,.05), 0 0 26px rgba(14,165,233,.08); }
        .v3-movement-track { position: absolute; left: 54px; right: 54px; top: 67px; height: 5px; border-radius: 999px; background: linear-gradient(90deg,rgba(96,165,250,.28),rgba(45,212,191,.9),rgba(129,140,248,.42)); box-shadow: 0 0 22px rgba(45,212,191,.22), inset 0 1px 0 rgba(255,255,255,.2); }
        .v3-movement-nodes { position: relative; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 10px; align-items: start; height: 100%; }
        .v3-movement-node { display: grid; grid-template-rows: 17px 16px 28px 18px 18px; justify-items: center; align-items: center; gap: 3px; color: #9eb2c8; font-size: 10px; line-height: 1.1; text-align: center; }
        .v3-movement-node span { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .v3-movement-dot { width: 16px; height: 16px; border-radius: 999px; background: #60a5fa; border: 2px solid rgba(5,19,35,.96); box-shadow: 0 0 14px rgba(96,165,250,.55); }
        .v3-movement-node.current .v3-movement-dot { width: 22px; height: 22px; background: #2dd4bf; box-shadow: 0 0 30px rgba(45,212,191,.72); }
        .v3-movement-node.primary-forward strong { color: #e9feff; text-shadow: 0 0 16px rgba(45,212,191,.22); }
        .v3-movement-node.primary-forward .v3-movement-dot { width: 24px; height: 24px; }
        .v3-movement-node.secondary-forward .v3-movement-dot { width: 18px; height: 18px; }
        .v3-movement-node.hot .v3-movement-dot { background: #22d3ee; box-shadow: 0 0 22px rgba(34,211,238,.52); }
        .v3-movement-node.cold .v3-movement-dot { background: #818cf8; box-shadow: 0 0 16px rgba(129,140,248,.4); }
        .v3-movement-node strong { color: #f8fbff; font-size: 12px; line-height: 1.1; text-transform: uppercase; letter-spacing: .06em; }
        .v3-mover-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; }
        .v3-mover-table { min-width: 0; padding: 8px 10px; border-top: 1px solid rgba(76,151,232,.22); background: linear-gradient(180deg,rgba(8,25,43,.72),rgba(4,16,30,.42)); }
        .v3-mover-table h3 { margin-bottom: 4px; color: #dff3ff; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
        .v3-mover-row { display: grid; grid-template-columns: minmax(0,1fr) 44px 46px; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid rgba(120,168,212,.12); color: #b9cbe0; font-size: 11.5px; }
        .v3-mover-row:first-of-type { border-top: 0; }
        .v3-mover-row span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .v3-mover-count { color: #f8fbff; font-weight: 850; text-align: right; }
        .v3-mover-delta { font-weight: 900; text-align: right; }
        .v3-mover-delta.hot { color: #2dd4bf; }
        .v3-mover-delta.cold { color: #a5b4fc; }
        .v3-mover-delta.flat { color: #9eb2c8; }
        .v3-league-grid, .v3-composition-grid, .v3-roadmap-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; }
        .v3-league-card, .v3-composition-card, .v3-roadmap-card { min-width: 0; border: 1px solid rgba(76,151,232,.28); border-radius: 8px; background: linear-gradient(180deg,rgba(11,32,55,.96),rgba(5,19,35,.94)); box-shadow: 0 0 0 1px rgba(56,189,248,.04), 0 12px 28px rgba(0,0,0,.16), inset 0 1px 0 rgba(186,230,253,.06); }
        .v3-league-card, .v3-composition-card { padding: 12px; display: grid; gap: 8px; }
        .v3-signal-kpis { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 8px; }
        .v3-signal-kpi { min-width: 0; padding: 10px; border: 1px solid rgba(77,151,232,.3); border-radius: 7px; background: rgba(9,30,53,.88); display: grid; gap: 3px; }
        .v3-signal-kpi span { color: #87a8c8; font-size: 9px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; }
        .v3-signal-kpi strong { color: #f2f8ff; font-size: 14px; line-height: 1.15; }
        .v3-signal-kpi small { color: #a9c7e3; font-size: 10.5px; line-height: 1.25; }
        .v3-mom-panel { padding: 14px; border: 1px solid rgba(76,151,232,.34); border-radius: 8px; background: linear-gradient(180deg,rgba(8,29,51,.97),rgba(4,17,31,.96)); box-shadow: 0 0 24px rgba(37,99,235,.08); display: grid; gap: 13px; }
        .v3-mom-body { display: grid; grid-template-columns: minmax(240px,.4fr) minmax(0,.6fr); gap: 12px; }
        .v3-mom-table { padding: 11px; border: 1px solid rgba(104,157,212,.18); border-radius: 6px; background: rgba(11,32,55,.5); display: grid; gap: 5px; }
        .v3-mom-table h3 { color: #e9f4ff; font-size: 12px; }
        .v3-mom-header, .v3-mom-row { display: grid; grid-template-columns: minmax(0,1fr) 46px 38px; gap: 8px; align-items: center; }
        .v3-mom-header { color: #7fa2c3; font-size: 9px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; padding: 3px 0; }
        .v3-mom-row { color: #cbdced; font-size: 11px; padding: 6px 0; border-top: 1px solid rgba(120,168,212,.13); }
        .v3-mom-row span:first-child { overflow-wrap: anywhere; } .v3-mom-row span:not(:first-child) { text-align: right; color: #e7f2ff; font-weight: 800; }
        .v3-league-card h3, .v3-composition-card h3, .v3-roadmap-card h3 { color: #ecf6ff; font-size: 13px; line-height: 1.25; }
        .v3-league-insight { margin-top: -3px; color: #8db4d8; font-size: 10px; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .v3-league-row { display: grid; grid-template-columns: 20px minmax(0,1fr) auto; gap: 7px; align-items: center; padding: 6px 0; border-top: 1px solid rgba(120,168,212,.14); color: #b9cbe0; font-size: 11.5px; }
        .v3-league-row:first-of-type { border-top: 0; }
        .v3-league-main { display: grid; gap: 2px; min-width: 0; }
        .v3-league-main a { min-width: 0; color: inherit; text-decoration: none; }
        .v3-league-main strong { display: block; color: #dcecff; font-size: 11.5px; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .v3-league-main a:hover strong { color: #7dd3fc; }
        .v3-league-main small { color: #88a1bc; font-size: 9.5px; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .v3-league-rank { color: #76b8fb; font-size: 10px; font-weight: 900; }
        .v3-league-count { color: #e4f1ff; font-weight: 900; }
        a.v3-league-count { text-decoration: none; }
        a.v3-league-count:hover { color: #7dd3fc; }
        .v3-league-bar { grid-column: 2 / -1; height: 2px; border-radius: 999px; overflow: hidden; background: rgba(77,128,178,.16); }
        .v3-league-bar span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg,#2563eb,#38bdf8); box-shadow: 0 0 8px rgba(56,189,248,.45); }
        .v3-league-signal { margin-top: 2px; padding-top: 7px; border-top: 1px solid rgba(120,168,212,.13); color: #9db7d1; font-size: 10.5px; line-height: 1.35; }
        .v3-composition-card { padding: 13px; gap: 0; overflow: hidden; }
        .v3-composition-card.blue { border-color: rgba(59,130,246,.38); }
        .v3-composition-card.indigo { border-color: rgba(129,140,248,.36); }
        .v3-composition-card-head { display: flex; align-items: center; gap: 8px; padding-bottom: 8px; }
        .v3-composition-card-head::before { content: ""; width: 6px; height: 6px; border-radius: 999px; background: #38bdf8; box-shadow: 0 0 10px rgba(56,189,248,.7); }
        .v3-composition-card.indigo .v3-composition-card-head::before { background: #818cf8; box-shadow: 0 0 10px rgba(129,140,248,.7); }
        .v3-composition-card-head h3 { margin: 0; }
        .v3-universe-note { display: block; margin-top: 5px; color: #91aecb; font-size: 10.5px; line-height: 1.4; }
        .v3-composition-coverage { display: grid; gap: 3px; padding: 0 0 8px; color: #9db7d1; font-size: 9.5px; line-height: 1.25; }
        .v3-composition-coverage > span { color: #83bce8; font-weight: 800; }
        .v3-composition-coverage strong { color: #b7cbe0; font-size: 9px; font-weight: 700; }
        .v3-composition-row { display: grid; gap: 6px; padding: 8px 0 7px; border-top: 1px solid rgba(120,168,212,.15); }
        .v3-composition-row-head { display: grid; grid-template-columns: 20px minmax(0,1fr) auto; gap: 7px; align-items: center; }
        .v3-composition-rank { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid rgba(96,165,250,.34); border-radius: 5px; background: rgba(37,99,235,.12); color: #8dccff; font-size: 9px; font-weight: 900; }
        .v3-composition-label { min-width: 0; color: #dcecff; font-size: 10.5px; font-weight: 750; line-height: 1.2; overflow-wrap: anywhere; }
        .v3-composition-row-head strong { display: inline-flex; align-items: baseline; gap: 5px; color: #f1f7ff; font-size: 10px; white-space: nowrap; }
        .v3-composition-row-head strong span:last-child { color: #9dbbda; font-size: 9.5px; }
        .v3-composition-track { height: 5px; overflow: hidden; border-radius: 999px; background: rgba(49,87,125,.26); box-shadow: inset 0 1px 1px rgba(0,0,0,.25); }
        .v3-composition-track span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg,#2563eb,#38bdf8); box-shadow: 0 0 9px rgba(56,189,248,.52); }
        .v3-composition-row.indigo .v3-composition-track span { background: linear-gradient(90deg,#4f46a5,#818cf8); box-shadow: 0 0 9px rgba(129,140,248,.45); }
        .v3-roadmap-card { padding: 13px; display: grid; gap: 8px; border-color: rgba(109,146,190,.23); }
        .v3-roadmap-card p { color: #a9bdd0; font-size: 11px; line-height: 1.45; }
        .v3-status { width: fit-content; color: #a8d5ff; background: rgba(37,99,235,.16); border: 1px solid rgba(96,165,250,.3); border-radius: 999px; padding: 3px 7px; font-size: 9px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; }
        .v3-bar-row { display: grid; grid-template-columns: minmax(110px,.85fr) minmax(0,1fr) 38px; gap: 10px; align-items: center; font-size: 12px; color: #c0d1e4; }
        .v3-bar-track { height: 8px; border-radius: 999px; background: rgba(14,39,63,.9); overflow: hidden; }
        .v3-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg,#2563eb,#0ea5e9); }
        .v3-bar-fill.amber { background: #b7791f; }
        .v3-bar-fill.indigo { background: #4f46a5; }
        .v3-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
        .v3-tabs span { padding: 6px 9px; border-radius: 999px; background: rgba(9,27,45,.92); border: 1px solid rgba(121,158,197,.18); color: #aebfd2; font-size: 11px; font-weight: 800; }
        .v3-tabs span:first-child { background: rgba(37,99,235,.72); color: #fff; border-color: rgba(147,197,253,.32); }
        table { width: 100%; border-collapse: collapse; background: rgba(7,22,37,.92); border: 1px solid rgba(121,158,197,.22); border-radius: 14px; overflow: hidden; }
        th { text-align: left; padding: 12px 10px; color: #91a8bf; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; background: rgba(10,31,50,.96); border-bottom: 1px solid rgba(121,158,197,.18); }
        td { padding: 12px 10px; color: #dbeafe; font-size: 13px; border-bottom: 1px solid rgba(121,158,197,.14); }
        .v3-metro-grid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; }
        .v3-metro-card { background: linear-gradient(180deg,rgba(9,27,45,.94),rgba(6,19,34,.94)); border: 1px solid rgba(121,158,197,.22); border-radius: 10px; padding: 13px; display: grid; gap: 5px; }
        .v3-watch { display: grid; grid-template-columns: minmax(240px,.35fr) minmax(0,1fr); gap: 14px; }
        select { height: 36px; border-radius: 10px; border: 1px solid rgba(121,158,197,.28); background: rgba(5,16,29,.94); color: #dbeafe; padding: 0 10px; font-weight: 800; }
        .v3-info { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 17px; height: 17px; border-radius: 999px; background: #f6f8fb; border: 1px solid #cbd8e6; color: #41546d; font-size: 10px; font-weight: 900; cursor: help; }
        .v3-tooltip { position: absolute; z-index: 10; right: 0; bottom: calc(100% + 8px); width: 260px; border-radius: 10px; background: #102136; color: #fff; padding: 10px; font-size: 12px; line-height: 1.35; box-shadow: 0 16px 32px rgba(0,0,0,.25); opacity: 0; pointer-events: none; transition: opacity 120ms ease; }
        .v3-info:hover .v3-tooltip, .v3-info:focus .v3-tooltip { opacity: 1; }
        @media (max-width: 1180px) { .v3-page { overflow: auto; } .v3-main { overflow: visible; } .v3-readout, .v3-primary-row, .v3-kpi-strip, .v3-support, .v3-analytics, .v3-watch { grid-template-columns: 1fr; } .v3-signal-forecast { height: auto; } .v3-signal-body { grid-template-columns: 1fr; } .v3-signal-list { max-height: 360px; border-right: 0; border-bottom: 1px solid rgba(125,162,199,.2); } .v3-signal-detail { max-height: none; overflow: visible; } }
        @media (max-width: 1180px) { .v3-league-grid, .v3-roadmap-grid, .v3-mover-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } .v3-composition-grid { grid-template-columns: 1fr; } }
        @media (max-width: 900px) { .v3-mom-body { grid-template-columns: 1fr; } }
        @media (max-width: 760px) { h1 { font-size: 31px; } .v3-metro-grid, .v3-league-grid, .v3-composition-grid, .v3-roadmap-grid, .v3-mover-grid { grid-template-columns: 1fr; } .v3-signal-kpis { grid-template-columns: repeat(2,minmax(0,1fr)); } }
        .workspace-shell {
          display: grid;
          grid-template-columns: minmax(280px, 290px) minmax(0, 1fr) minmax(300px, 320px);
          grid-template-rows: minmax(0, 1fr);
          gap: 18px;
          align-items: stretch;
          justify-content: center;
          width: 100%;
          max-width: 100%;
          height: calc(100vh - 126px);
          min-width: 0;
          min-height: 0;
          overflow: hidden;
        }
        @media (max-width: 1180px) {
          .workspace-shell {
            grid-template-columns: minmax(0, 1fr);
            grid-template-rows: auto;
            height: auto;
            overflow: visible;
          }
          .workspace-shell > :global(.ccc-scroll-rail) {
            max-width: none !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
          }
          .v3-main { order: -1; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
          .v3-league-main strong { white-space: normal; }
          .v3-kpi-reserve { display: none; }
          .v3-view-toggle { grid-template-columns: repeat(2,minmax(0,1fr)); grid-template-rows: auto; }
        }
        @media (max-width: 760px) {
          .v3-readout { min-height: 0; padding: 16px; }
          .v3-readout h1 { font-size: 28px; line-height: 1.08; }
          .v3-kpi { padding: 6px; }
          .v3-signal-head { grid-template-columns: minmax(0,1fr); }
          .v3-signal-tabs { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); }
          .v3-signal-tabs button { padding: 0 6px; }
          .v3-movement-line { padding-inline: 4px; }
          .v3-movement-nodes { gap: 4px; }
          .v3-movement-node { grid-template-rows: 26px 26px 28px auto auto; }
          .v3-movement-node span { white-space: normal; }
          .v3-movement-track { top: 81px; left: 13%; right: 13%; }
        }
      `}</style>

      <div className="workspace-shell">
        <aside
          className="ccc-scroll-rail ccc-scroll-rail-left"
          style={{ position: "relative", alignSelf: "stretch", display: "grid", gap: "8px", minWidth: 0, minHeight: 0, width: "100%", maxWidth: "280px", height: "calc(100vh - 126px)", maxHeight: "calc(100vh - 126px)", overflow: "hidden", paddingRight: "2px" }}
        >
          <div style={{ height: "100%", maxHeight: "100%", overflowY: "auto", overflowX: "hidden", overscrollBehaviorY: "contain", WebkitOverflowScrolling: "touch", paddingRight: "4px", paddingBottom: "6px" }}>
            <SharedFilterRail
              filters={filters}
              filterOptions={filterOptions}
              openSections={{
                dateTiming: openFilters["Date & Timing"],
                location: openFilters.Location,
                marketSegments: openFilters["Market Segments"],
                participation: openFilters.Participation,
                organizers: openFilters.Organizers,
              }}
              onToggleSection={(section) => {
                const labels = { dateTiming: "Date & Timing", location: "Location", marketSegments: "Market Segments", participation: "Participation", organizers: "Organizers" } as const;
                const label = labels[section];
                setOpenFilters((current) => ({ ...current, [label]: !current[label] }));
              }}
              onDateRangeChange={(dateRange) => { setViewScope("filtered"); setFilters((current) => ({ ...current, dateRange })); }}
              onToggleFilter={toggleFilterValue}
              onClear={clearFilters}
              filterMatchingControl={<FilterMatchingControl value={filterMode} onChange={updateFilterMode} minimal />}
              quickFeeds={quickFeedRows.map(([title, count, color, icon, onClick]) => ({ key: title, title, count, color, icon, onClick }))}
            />
          </div>
        </aside>

        <main className="v3-main">
          <section className="v3-panel v3-readout">
            <div className="v3-hero-copy">
              <div className="v3-eyebrow">Market Intel</div>
              <h1>Capital Markets Conference Intelligence</h1>
              <p className="v3-hero-primary">A forward-looking view of where issuer access, investor concentration, industry activity, and market attention are building across the conference landscape.</p>
              <p className="v3-hero-body">Capital Conference Database transforms conference records into market-intelligence signals for investor relations, business development, bankers, and capital markets teams. Instead of only showing what events exist, Market Intel helps surface where attention is concentrating, where activity is clustering, and where the strongest market signals are emerging.</p>
            </div>
          </section>

          <section className="v3-kpi-strip" aria-label="Market Intel KPI strip">
            <div className="v3-kpi-reserve" aria-hidden="true" />
            <div className="v3-view-toggle" aria-label="Market Intel scope">
              <button type="button" className={viewScope === "full" ? "is-active" : ""} onClick={() => setViewScope("full")}>Full Market</button>
              <button type="button" className={viewScope === "filtered" ? "is-active" : ""} onClick={() => setViewScope("filtered")}>Current Filter View</button>
            </div>
            <div className="v3-kpi-grid">
              {liveKpis.map(([label, value, note], index) => (
                <div
                  className="v3-kpi"
                  key={label}
                  style={{ "--kpi-accent": ["#f8fafc", "#67e8f9", "#5eead4", "#fbbf24", "#60a5fa", "#a78bfa"][index] } as CSSProperties}
                >
                  <span>{label}</span>
                  <strong>{value}</strong>
                  <small>{note}</small>
                </div>
              ))}
            </div>
            {isFiltering ? <div style={{ color: "#8fb3df", fontSize: "11px", fontWeight: 800, gridColumn: "2 / -1" }}>Updating filtered Market Intel…</div> : null}
          </section>

          <section className={`v3-signal-forecast ${isHotSignal ? "hot" : "cluster"}`}>
            <div className="v3-signal-head">
              <div>
                <div className="v3-signal-titleline">
                  <span className="v3-signal-icon">{activeForecastMode.icon}</span>
                  <h2>{activeForecastMode.title}</h2>
                </div>
                <p>{activeForecastMode.description}</p>
              </div>
              <div className="v3-signal-tabs" aria-label="Market Signal Forecast tabs">
                {(Object.entries(forecastModes) as [ForecastMode, (typeof forecastModes)[ForecastMode]][]).map(([mode, config]) => (
                  <button
                    type="button"
                    key={mode}
                    className={signalTab === mode ? `is-active ${mode === "hotWeeks" ? "hot" : "cluster"}` : ""}
                    onClick={() => setSignalTab(mode)}
                  >
                    {config.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="v3-signal-body">
              <div className="v3-signal-list">
                {isHotSignal
                  ? liveHotWeeks.map((row, index) => (
                    <button type="button" className={`v3-signal-item ${index === selectedHotWeekIndex ? "is-active" : ""}`} key={row.weekStart} onClick={() => setSelectedHotWeekIndex(index)}>
                        <span className="v3-rank">{index + 1}</span>
                        <span>
                          <strong>{row.label}</strong>
                        <span className="v3-signal-meta"><span>{row.count} event{row.count === 1 ? "" : "s"}</span><span>{row.cityCount} cities</span><span className={index === selectedHotWeekIndex ? "v3-hot-tag" : ""}>{row.eventCharacter}</span></span>
                        <span className="v3-signal-reason">{compactForecastText(row.summary)}</span>
                      </span>
                    </button>
                  ))
                  : liveClusters.length ? liveClusters.map((row, index) => (
                    <button type="button" className={`v3-signal-item ${index === selectedClusterIndex ? "is-active" : ""}`} key={row.metro} onClick={() => setSelectedClusterIndex(index)}>
                        <span className="v3-rank">{index + 1}</span>
                        <span>
                          <strong>{row.metro}{row.window ? ` - ${row.window}` : ""}</strong>
                          <span className="v3-signal-meta"><span>{row.events}</span><span>{row.cityCount} cities</span><span>{row.eventCharacter}</span>{row.sector !== "Not classified" ? <span>{row.sector}</span> : null}</span>
                        <span className="v3-signal-reason">{compactForecastText(row.summary)}</span>
                      </span>
                    </button>
                  )) : <ClusterEmptyState filtered={viewScope === "filtered" && hasActiveFilters} />}
              </div>

              <div className="v3-signal-detail">
                <div>
                  <h3>{isHotSignal ? "Why this week matters" : "Why this cluster matters"}</h3>
                </div>
                <p className="v3-detail-summary">{isHotSignal ? activeHotWeek?.detail || "No dated events are available for this week." : activeCluster?.detail || "No qualifying metro planning clusters detected in the current view."}</p>

                {isHotSignal && activeHotWeek ? (
                  <div>
                    <div className="v3-detail-label">Top cities</div>
                    <p>{activeHotWeek.topCities.slice(0, 3).join(" · ") || "Not available"}{activeHotWeek.cityCount ? ` · ${activeHotWeek.cityCount} cities total` : ""}</p>
                  </div>
                ) : !isHotSignal && activeCluster ? (
                  <div>
                    <div className="v3-detail-label">Cities Included</div>
                    <p>{activeCluster.cities ?? activeCluster.metro}</p>
                  </div>
                ) : null}

                <div>
                  <div className="v3-detail-label">{isHotSignal ? "Hot Week Events" : "Clustered Events"}</div>
                  <div className="v3-feature-list">
                    {isHotSignal ? (
                      isLoadingHotWeekEvents ? <div>Loading events…</div> : hotWeekEvents.length ? hotWeekEvents.map((event) => (
                        <div key={event.id}>
                          <strong>{event.title}</strong>
                          <span>{event.startDate}{event.city ? ` · ${event.city}${event.state ? `, ${event.state}` : ""}` : ""}</span>
                        </div>
                      )) : <div>No events are available for this week.</div>
                    ) : activeCluster ? (
                      activeCluster.eventDetails?.length ? activeCluster.eventDetails.slice(0, 5).map((event: ForecastEvent) => (
                        <div key={`${event.title}-${event.startDate || ""}`}>
                          <strong>{event.title}</strong>
                          {event.startDate || eventLocation(event) ? <span>{[event.startDate, eventLocation(event)].filter(Boolean).join(" · ")}</span> : null}
                        </div>
                      )) : <div>No event details are available for this cluster.</div>
                    ) : <ClusterEmptyState filtered={viewScope === "filtered" && hasActiveFilters} />}
                  </div>
                  {isHotSignal && activeHotWeek ? (
                    <a className="v3-link" href={discoveryHref({ fromDate: activeHotWeek.weekStart, toDate: activeHotWeek.weekEnd })}>
                      View all events in hot week →
                    </a>
                  ) : !isHotSignal && activeCluster ? (
                    <a className="v3-link" href={discoveryHref({ fromDate: activeCluster.startDate, toDate: activeCluster.endDate, cities: activeCluster.cityCount === 1 ? (activeCluster.cities ?? "").split(" · ").filter(Boolean) : [], eventIds: activeCluster.eventDetails.map((event: ForecastEvent) => event.id).filter(Boolean) })}>
                      View all events in cluster →
                    </a>
                  ) : null}
                </div>

                {!isHotSignal && activeCluster ? (
                  <div>
                    <div className="v3-detail-label">Key signals</div>
                    {(() => {
                      const signals = activeCluster.keySignals || (activeCluster.signals ?? "").split(" · ").filter(Boolean);
                      return <div className="v3-chipline">{signals.slice(0, 3).map((signal: string) => <span key={signal}>{signal}</span>)}{signals.length > 3 ? <span>+{signals.length - 3} more</span> : null}</div>;
                    })()}
                  </div>
                ) : null}

                <div className="v3-metric-row">
                  {(isHotSignal
                    ? [
                      ["Events", String(activeHotWeek?.count || 0)],
                      ["Cities", String(activeHotWeek?.cityCount || 0)],
                      ["Character", activeHotWeek?.eventCharacter || "Not classified"],
                      ["Industry", activeHotWeek?.publicCompanySector || "Not classified"],
                    ]
                    : [
                      ["Events", String((activeCluster?.events || "0").match(/\d+/)?.[0] || 0)],
                      ["Cities", String(activeCluster?.cityCount || 0)],
                      ["Character", activeCluster?.eventCharacter || "Not classified"],
                      ["Industry", activeCluster?.sector || "Not classified"],
                    ]
                  ).map(([label, value]) => <div className="v3-metric-cell" key={label}><span>{label}</span><strong>{value}</strong></div>)}
                </div>

                <div>
                  <div className="v3-detail-label">{isHotSignal ? "Supporting Context" : "Comparable rationale"}</div>
                  <p className="v3-detail-supporting">{isHotSignal ? activeHotWeek?.supportingContext || "This view is based on the current Market Intel filters." : activeCluster?.supportingContext || "Derived when tracked events share enough cluster signals."}</p>
                </div>

                {!isHotSignal ? <p style={{ color: "#8fa8c3", fontSize: "10px", lineHeight: 1.4 }}>Cluster priority reflects event density, shared signals, access relevance, investor relevance, and timing proximity. It is a planning-priority signal, not a quality ranking.</p> : null}

              </div>
            </div>
          </section>

          <section className="v3-section">
            <div className="v3-section-head"><div className="v3-eyebrow">Database Market Signals</div><h2>30-Day Market Movement</h2><p>Approved events by event start date across rolling prior, current, next, and following 30-day windows.</p></div>
            <div className="v3-market-tape">
              <div className="v3-movement-line" aria-label="Hot and cold rolling 30-day movement line">
                <div className="v3-movement-track" />
                <div className="v3-movement-nodes">
                  {movementWindows.map((window, index) => (
                    <div className={`v3-movement-node ${index === 1 ? "current" : ""} ${index === 2 ? "primary-forward" : ""} ${index === 3 ? "secondary-forward" : ""} ${movementTone(window.change)}`} key={window.key}>
                      <strong>{window.label}</strong>
                      <span>{window.rangeLabel}</span>
                      <span className="v3-movement-dot" style={{ transform: `scale(${0.82 + (window.count / rollingVolumeMax) * 0.48})` }} />
                      <span>{formatNumber(window.count)} conferences</span>
                      <span className={`v3-tape-delta ${movementTone(window.change)}`}>{windowMovementLabel(window)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="v3-mover-grid">
                {moverGroups.map(([title, rows]) => (
                  <div className="v3-mover-table" key={title}>
                    <h3>{title}</h3>
                    {rows.length ? rows.map((row) => (
                      <div className="v3-mover-row" key={row.label}>
                        <span>{row.label}</span>
                        <span className="v3-mover-count">{formatNumber(row.count)}</span>
                        <span className={`v3-mover-delta ${movementTone(row.change)}`}>{moverMovementLabel(row)}</span>
                      </div>
                    )) : <EmptyState>Not enough mapped month data is available yet.</EmptyState>}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="v3-section">
            <div className="v3-section-head"><div className="v3-eyebrow">Upcoming Market Composition</div><h2>Market Composition</h2><p>How the current conference index is distributed across event structure, audience, industry, investment focus, and location.</p><small className="v3-universe-note">{formatNumber(displayAggregates.events)} approved upcoming events. Events may carry more than one classification; shares can exceed 100% in aggregate.</small></div>
            <div className="v3-composition-grid">
              {compositionCards.map((card) => <div className={`v3-composition-card ${card.tone}`} key={card.title}><div className="v3-composition-card-head"><h3>{card.title}</h3></div><div className="v3-composition-coverage"><span>{card.shareLabel}</span><strong>{card.coverageLabel}: {formatNumber(card.coverage.populatedCount)} of {formatNumber(card.coverage.universeCount)} events classified · {card.coverage.coveragePct}% coverage</strong></div>{card.rows.length ? card.rows.map((row, index) => <CompositionBar key={row.label} rank={index + 1} label={row.label} count={row.count} share={row.share} tone={card.tone} shareLabel={card.shareLabel} />) : <EmptyState>Not enough mapped data is available yet.</EmptyState>}</div>)}
            </div>
          </section>

          {false && <>
          <section className="v3-support">
            <div className="v3-support-card">
              <div className="v3-eyebrow">Notable Signals</div>
              <h3>Current Readouts</h3>
              {notableSignals.length ? notableSignals.map((signal: string) => <div className="v3-muted-row" key={signal}>{signal}</div>) : <EmptyState>Not enough approved event data to calculate notable movement yet.</EmptyState>}
            </div>
            <div className="v3-support-card">
              <div className="v3-eyebrow">Signal Changes</div>
              <h3>Database Movement</h3>
              {signalChanges ? <>
                <div className="v3-muted-row">{signalChanges.addedInLast30Days} added in the last 30 days</div>
                <div className="v3-muted-row">{signalChanges.updatedInLast30Days} updated in the last 30 days</div>
                {signalChanges.latestActivityDate ? <div className="v3-muted-row">Latest database movement: {signalChanges.latestActivityDate}</div> : null}
              </> : <EmptyState>No Created or Last Modified values are available for this view yet.</EmptyState>}
            </div>
            <div className="v3-support-card">
              <div className="v3-eyebrow">Access Signal Mix</div>
              <h3>Classified Access</h3>
              {accessRows.length ? accessRows.slice(0, 4).map((row) => <div className="v3-muted-row" key={row.label}>{row.label}: {row.count} approved events</div>) : <EmptyState>Company Participants and Event Features are required to calculate access signal mix.</EmptyState>}
              {accessRead ? <p style={{ marginTop: 8 }}>{accessRead}</p> : null}
            </div>
          </section>

          <section className="v3-panel">
            <div style={{ display: "grid", gap: 6, marginBottom: 14 }}><div className="v3-eyebrow">Data / Analytics</div><h2>Signal Breakdowns</h2></div>
            <div className="v3-analytics">
              <div className="v3-data-card"><h3>Industry Breakdown</h3>{sectorRows.length ? sectorRows.map((row) => <Bar key={row.label} label={row.label} value={row.pct} />) : <EmptyState>Industry is required to calculate this signal.</EmptyState>}</div>
              <div className="v3-data-card"><h3>Investment Focus Mix</h3>{focusRows.length ? focusRows.map((row) => <Bar key={row.label} label={row.label} value={row.pct} />) : <EmptyState>Investment Focus is required to calculate this signal.</EmptyState>}</div>
              <div className="v3-data-card"><h3>Event Character Mix</h3>{characterRows.length ? characterRows.map((row) => <Bar key={row.label} label={row.label} value={row.pct} tone="indigo" />) : <EmptyState>Event Character is required to calculate this signal.</EmptyState>}</div>
              <div className="v3-data-card"><h3>Audience &amp; Access Signal Mix</h3>{accessRows.length ? accessRows.map((row) => <Bar key={row.label} label={row.label} value={row.pct} />) : <EmptyState>Company Participants and Event Features are required to calculate this signal.</EmptyState>}</div>
            </div>
          </section>

          <section className="v3-support">
            <div className="v3-support-card">
              <div className="v3-eyebrow">Industry Momentum</div>
              <h3>Change in Tracked Conference Activity</h3>
              {sectorMomentum.length ? sectorMomentum.map((row: any) => <div className="v3-muted-row" key={row.sector}>{row.sector}: {row.currentCount} current vs {row.priorCount} prior ({row.change >= 0 ? "+" : ""}{row.change})</div>) : <EmptyState>Not enough prior-period data to calculate industry momentum yet.</EmptyState>}
            </div>
            <div className="v3-support-card">
              <div className="v3-eyebrow">Metro Momentum</div>
              <h3>Metro Movement</h3>
              {metroMomentum.length ? metroMomentum.map((row: any) => <div className="v3-muted-row" key={row.metroMarket}>{row.metroMarket}: {row.currentCount} current vs {row.priorCount} prior · {row.topSector || "No industry signal"}</div>) : <EmptyState>Not enough prior-period city data to calculate metro momentum yet.</EmptyState>}
            </div>
            <div className="v3-support-card">
              <div className="v3-eyebrow">Organizer Movement</div>
              <h3>Organizer Activity</h3>
              {organizerMovement.length ? organizerMovement.map((row: any) => <div className="v3-muted-row" key={row.organizer}>{row.organizer}: {row.currentCount} current vs {row.priorCount} prior · {row.topSector || "No industry signal"}</div>) : <EmptyState>Not enough prior-period organizer data to calculate organizer movement yet.</EmptyState>}
            </div>
          </section>

          <section className="v3-panel">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "end", marginBottom: 14, flexWrap: "wrap" }}><div><div className="v3-eyebrow">Organizer League Table</div><h2>Organizer Supply</h2></div><div className="v3-tabs">{["Overall Supply", "Issuer Access", "Investor Relevant", "Structured Access", "Deal / BD"].map((tab) => <span key={tab}>{tab}</span>)}</div></div>
            {organizerRows.length ? <table><thead><tr>{["Rank", "Organizer", "Events", "Access Signals", "Top Metro", "Next Event"].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{organizerRows.map((row: any) => <tr key={row.organizer}><td>{row.rank}</td><td>{row.organizer}</td><td>{row.totalEvents}</td><td>{row.issuerAccessEvents}</td><td>{row.nextEventCity || "N/A"}</td><td>{row.nextEventTitle || "N/A"}</td></tr>)}</tbody></table> : <EmptyState>Organizer is required to calculate organizer supply.</EmptyState>}
          </section>

          <section className="v3-panel">
            <div style={{ display: "grid", gap: 6, marginBottom: 14 }}><div className="v3-eyebrow">Geography / Metro</div><h2>Metro Analytics</h2></div>
            {metroRows.length ? <div className="v3-metro-grid">{metroRows.map((row: any) => <div className="v3-metro-card" key={`${row.city}-${row.state}`}><h3>{[row.city, row.state].filter(Boolean).join(", ")}</h3><strong>{row.totalEvents} events</strong><span>{row.topSector || "No industry signal"}</span><span>{row.topMarketFocus || "No focus signal"}</span></div>)}</div> : <EmptyState>City, state, and region are required to calculate metro analytics.</EmptyState>}
          </section>

          <section className="v3-panel v3-watch">
            <div style={{ display: "grid", gap: 8 }}><div className="v3-eyebrow">Local Market Intel</div><h2>Region / Metro Signals</h2><p>Uses selected region, state, or metro filters from approved event records.</p></div>
            <div className="v3-analytics" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>{localSelection ? (localRows.length ? localRows.map((row: any) => <div className="v3-data-card" key={`${row.city}-${row.state}`}><h3>{[row.city, row.state].filter(Boolean).join(", ")}</h3><div className="v3-muted-row">{row.totalEvents} approved events</div><div className="v3-muted-row">{row.issuerAccessEvents} issuer-access signals</div><div className="v3-muted-row">{row.nextEvent?.title || "No upcoming event title available"}</div></div>) : <div className="v3-data-card" style={{ gridColumn: "1 / -1" }}>No approved events match the selected local filtered view.</div>) : <div className="v3-data-card" style={{ gridColumn: "1 / -1" }}>Select a region, state, or metro to view local conference signals.</div>}</div>
          </section>

          </>}

          <section className="v3-section">
            <div className="v3-section-head"><div className="v3-section-title-row"><div><div className="v3-eyebrow">Upcoming Conferences</div><h2>Market Leaderboards</h2></div><div className="v3-window-toggle" aria-label="Select leaderboard window">{leaderboardWindowOptions.map((days) => <button type="button" key={days} className={leaderboardWindowDays === days ? "active" : ""} onClick={() => setLeaderboardWindowDays(days)}>{days}D</button>)}</div></div><p>{formatNumber(displayAggregates.events)} approved upcoming events in the current view, ranked over the next {leaderboardWindowDays} days.</p></div>
            <div className="v3-league-grid">
              {leaderboardCards.map((card) => {
                const context = leaderboardContext[card.title];
                const rows = card.rows as Array<{ label: string; count: number }>;
                const insight = context?.leadLabel ? `${leaderboardInsightPrefix(card.title)}: ${context.leadLabel}` : "";
                return <div className="v3-league-card" key={card.title}>
                  <h3>{card.title}</h3>
                  {insight ? <div className="v3-league-insight">{insight}</div> : null}
                  {rows.length ? rows.slice(0, 5).map((row, index, list) => {
                    const rowHref = leaderboardDiscoveryHref({ title: card.title, label: row.label, fromDate: leaderboardSource.startDate, toDate: leaderboardSource.endDate });
                    return <div className="v3-league-row" key={row.label}>
                      <span className="v3-league-rank">{index + 1}</span>
                      <span className="v3-league-main"><a href={rowHref}><strong>{row.label}</strong></a>{context?.rowContext?.[row.label] ? <small>{context.rowContext[row.label]}</small> : null}</span>
                      <a className="v3-league-count" href={rowHref} aria-label={`View ${row.count} ${row.label} events in Discovery`}>{row.count}</a>
                      <div className="v3-league-bar"><span style={{ width: `${Math.max(8, Math.round((row.count / Math.max(...list.map((item) => item.count), 1)) * 100))}%` }} /></div>
                    </div>;
                  }) : <EmptyState>{card.empty}</EmptyState>}
                  {context?.signalRead ? <div className="v3-league-signal">{context.signalRead}</div> : null}
                </div>;
              })}
            </div>
          </section>

          <section className="v3-section">
            <div className="v3-section-head"><div className="v3-eyebrow">Roadmap</div><h2>Intelligence Layer Coming Soon</h2><p>We are expanding the classification layer behind Market Intel to support deeper comparisons, industry movement, access signals, and conference relevance scoring.</p></div>
            <div className="v3-roadmap-grid">
              {roadmapCards.map(([title, description, status]) => <div className="v3-roadmap-card" key={title}><span className="v3-status">{status}</span><h3>{title}</h3><p>{description}</p></div>)}
            </div>
          </section>
        </main>

        <ControlPanel
          syncDescription="Keep this view synced to your calendar. Changes update on your calendar provider's refresh schedule."
          calendarPlatforms={[
            { label: "Google", brand: "google", onClick: () => openMarketCalendar("google") },
            { label: "Apple", brand: "apple", onClick: () => openMarketCalendar("apple") },
            { label: "Outlook", brand: "outlook", onClick: () => openMarketCalendar("outlook") },
          ]}
          selectedCount={0}
          workspace={{
            selectedIds: [], onClearSelection: () => {},
            schedule: {
              ids: scheduledEventIds, status: scheduleStatus, busy: scheduleBusy,
              add: (ids) => addToSchedule(ids),
              remove: async (ids) => { for (const id of ids) if (!await removeFromSchedule(id)) return false; return true; },
              view: () => window.location.assign("/my-view#my-schedule"),
            },
            lists: {
              items: savedLists, status: listsStatus, busy: listsBusy, create: createList,
              add: addEventsToList, remove: removeEventsFromList,
              view: (id) => window.location.assign(`/my-view?list=${encodeURIComponent(id)}`),
              rename: renameList, delete: deleteList,
            },
            views: {
              items: savedViews, status: viewsStatus, busy: viewsBusy,
              create: () => { void saveCurrentView(); },
              view: (view) => loadSavedView(view.id),
              rename: renameSavedView, delete: deleteSavedView,
            },
          }}
          calendarSyncHelp={
            <ContextHelpIcon
              title="Calendar Sync"
              ariaLabel="Help: Calendar Sync"
              items={[
                { label: "Current filtered view", description: "Calendar Sync turns the current filtered view into a live calendar feed." },
                { label: "Add to your calendar", description: "Add the feed to Google Calendar, Apple Calendar, or Outlook." },
                { label: "Refresh timing", description: "Matching events appear when your calendar app refreshes the feed. Refresh timing is controlled by your calendar provider." },
              ]}
            />
          }
          quickActionsHelp={
            <ContextHelpIcon
              title="Control Panel"
              ariaLabel="Help: Control Panel"
              compact
              items={[
              { label: "Selected events", description: "Manage selected conferences in Schedule or Lists below." },
              { label: "Clear and Share", description: "Clear the current selection or share links to selected conferences." },
              { label: "Saved Filter Sets", description: "Save and restore conference filtering criteria below." },
            ]}
          />
        }
        quickActionsMessage={viewActionMessage || scheduleActionMessage || undefined}
        quickActions={quickActions.map((action, index) => ({
            label: action,
            kind: ["clear", "share", "saveView", "saveSelected", "schedule"][index] as "clear" | "share" | "saveView" | "saveSelected" | "schedule",
            accent: ["#9fc3ff", "#8fd0ff", "#7ad6c8", "#ffbf66", "#6ee7d4"][index],
            disabled: action === "Clear Selection" || action === "Share Selected",
            description: action === "Add to Schedule" ? "Select one or more event cards to add them to your schedule." : undefined,
            onClick: action === "Add to Schedule" ? () => setScheduleActionMessage("Select one or more event cards to add them to your schedule.") : action === "Save Filter Set" ? () => { void saveCurrentView(); } : undefined,
          })).filter((action) => accountsEnabled || action.kind === "clear" || action.kind === "share")}
          savedSections={accountsEnabled ? [
            {
              title: "Schedule",
              icon: "lists",
              count: scheduledEventIds.length,
              countLabel: scheduleStatus === "loading" ? "Loading..." : scheduleStatus === "error" ? "Unavailable" : `${scheduledEventIds.length} events`,
              isOpen: eventScheduleOpen,
              onToggle: () => setEventScheduleOpen((value) => !value),
              children: (
                <div style={{ display: "grid", gap: "8px", padding: "0 14px 14px" }}>
                  {scheduleStatus === "loading" ? (
                    <div style={{ color: "#9fb6d4", fontSize: "12.5px" }}>Loading your schedule...</div>
                  ) : scheduleStatus === "error" ? (
                    <div style={{ color: "#f2b7c4", fontSize: "12.5px" }}>{scheduleError} <button type="button" onClick={() => void refreshSchedule()}>Retry</button></div>
                  ) : scheduledEventIds.length ? (
                    <>
                      <div style={{ color: "#9fb6d4", fontSize: "12px", lineHeight: 1.35 }}>{scheduledEventIds.length} event{scheduledEventIds.length === 1 ? "" : "s"} in your schedule.</div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <button type="button" onClick={loadEventSchedule} style={{ height: "28px", borderRadius: "8px", border: "1px solid rgba(96,165,250,0.42)", background: "rgba(37,99,235,0.22)", color: "#dbeafe", fontSize: "11px", fontWeight: 800, cursor: "pointer", padding: "0 12px" }}>Load</button>
                        <button type="button" onClick={clearEventSchedule} disabled={scheduleBusy} style={{ border: "none", background: "transparent", color: "#9fc3e7", fontSize: "11px", fontWeight: 800, cursor: "pointer", padding: "3px 0" }}>Clear schedule</button>
                      </div>
                    </>
                  ) : (
                    <div style={{ color: "#9fb6d4", fontSize: "12.5px", lineHeight: 1.4 }}>{scheduleStatus === "anonymous" ? "Sign in to build Schedule." : "Add events from Discovery to build your schedule."}</div>
                  )}
                </div>
              ),
            },
            {
              title: "Lists", icon: "lists", count: savedLists.length,
              countLabel: listsStatus === "loading" ? "Loading..." : listsStatus === "error" ? "Unavailable" : `${savedLists.length} saved`,
              isOpen: savedListsOpen, onToggle: () => setSavedListsOpen((value) => !value),
              children: <div style={{ padding: "0 14px 14px", color: "#9fb6d4", fontSize: "12.5px" }}>
                {listsStatus === "error" ? <>{listsError} <button type="button" onClick={() => void refreshLists()}>Retry</button></> :
                  listsStatus === "loading" ? "Loading your lists..." :
                  listsStatus === "anonymous" ? "Sign in to view Lists." :
                  savedLists.length ? savedLists.map((list) => <div key={list.id} style={{ padding: "6px 0" }}>{list.name} · {list.eventIds.length} events</div>) : "No saved lists yet."}
              </div>,
            },
            {
              title: "Saved Filter Sets", icon: "views", count: savedViews.length,
              countLabel: viewsStatus === "loading" ? "Loading..." : viewsStatus === "error" ? "Unavailable" : `${savedViews.length} ${savedViews.length === 1 ? "set" : "sets"}`,
              isOpen: savedViewsOpen, onToggle: () => setSavedViewsOpen((value) => !value),
              children: <div style={{ display: "grid", gap: "8px", padding: "0 14px 14px", color: "#9fb6d4", fontSize: "12.5px" }}>
                {viewsStatus === "loading" ? "Loading saved filter sets..." : viewsStatus === "error" ? <>{viewsError} <button type="button" onClick={() => void refreshSavedViews()}>Retry</button></> : viewsStatus === "anonymous" ? "Sign in to save and load filter sets." : savedViews.length ? savedViews.map((view) => <div key={view.id} style={{ border: "1px solid rgba(147,197,253,0.18)", borderRadius: "8px", padding: "8px" }}>
                  <div style={{ color: "#dbeafe", fontWeight: 700, marginBottom: "6px" }}>{view.name}</div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button type="button" onClick={() => loadSavedView(view.id)} style={{ height: "26px", borderRadius: "7px", border: "1px solid rgba(147,197,253,0.28)", background: "rgba(147,197,253,0.08)", color: "#dbeafe", fontSize: "10.5px", cursor: "pointer", padding: "0 10px" }}>Load Filter Set</button>
                    <button type="button" disabled={viewsBusy} onClick={() => void renameCurrentView(view.id)} style={{ height: "26px", borderRadius: "7px", border: "1px solid rgba(147,197,253,0.28)", background: "rgba(147,197,253,0.08)", color: "#dbeafe", fontSize: "10.5px", cursor: "pointer", padding: "0 10px" }}>Rename Filter Set</button>
                    <button type="button" disabled={viewsBusy} onClick={() => void removeCurrentView(view.id)} style={{ height: "26px", borderRadius: "7px", border: "1px solid rgba(190,102,122,0.36)", background: "rgba(118,46,63,0.18)", color: "#f2b7c4", fontSize: "10.5px", cursor: "pointer", padding: "0 10px" }}>Delete Filter Set</button>
                  </div>
                </div>) : "No saved filter sets yet."}
              </div>,
            },
          ] : []}
        />
      </div>
    </div>
  );
}
