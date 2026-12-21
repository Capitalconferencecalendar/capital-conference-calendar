"use client";

import { type Dispatch, type RefObject, type SetStateAction } from "react";
import AddToCalendar from "../AddToCalendar";
import ContextHelpIcon from "./ContextHelpIcon";
import type { WorkspaceEvent } from "../../discovery/DiscoveryClient";
import type { SavedViewFilters } from "../../../lib/supabase/useSavedViews";
import { buildDescription } from "../../../lib/discoveryCardHelpers";
import { normalizeExternalUrl } from "../../../lib/discoveryCardHelpers";
import { trackWebsiteActivity } from "../../../lib/websiteActivityClient";

export type CardBadge = { label: string; tone: "hot" | "cluster" | "theme" };
export type CardTag = { label: string; filterKey: Exclude<keyof SavedViewFilters, "dateRange">; filterLabel: string };
export type CardCluster = { label: string; weekStart: string; weekEnd: string };
export type DiscoveryEventCardProps = {
  variant?: "compact" | "detailed";
  savedListCard?: boolean;
  onToggleExpanded?: () => void;
  e: WorkspaceEvent; index: number; selected: boolean; scheduled: boolean; isHot: boolean; isCluster: boolean; isFeatured: boolean;
  parts: { month: string }; isMultiDay: boolean; dayRangeDisplay: string; dowRangeDisplay: string; eventYear: number;
  visibleBadges: CardBadge[]; cityLabel: string; venueLine: string; signalAccent: string; marketSignal: string;
  relatedLine: string; hasRelatedMarketView: boolean; sameCityWeekCount: number; themeTags: string[];
  externalUrl: string; classificationDisplayTags: CardTag[];
  matchedHotWeek?: { weekStart: string; weekEnd: string }; weekStart: string; matchedCluster?: CardCluster;
  hoveredCardId: string | null; setHoveredCardId: Dispatch<SetStateAction<string | null>>;
  focusedEventId: string | null; firstResultCardRef: RefObject<HTMLElement | null>;
  onCardSelect: (event: WorkspaceEvent) => void; onToggleSelect: (id: string) => void;
  onHotWeek: (from: string, to: string) => void; onCluster: (from: string, to: string, city: string) => void;
  onRelated: (from: string, to: string, city?: string, theme?: string) => void;
  onClassification: (key: Exclude<keyof SavedViewFilters, "dateRange">, value: string) => void;
  isClassificationActive: (key: Exclude<keyof SavedViewFilters, "dateRange">, value: string) => boolean;
};

function CardDateBlock({ parts, isMultiDay, dayRangeDisplay, dowRangeDisplay, eventYear, isHot, isCluster, compact = false }: {
  parts: { month: string }; isMultiDay: boolean; dayRangeDisplay: string; dowRangeDisplay: string;
  eventYear: number; isHot: boolean; isCluster: boolean; compact?: boolean;
}) {
  return <span style={{
    display: "inline-grid", placeItems: "center", width: compact ? "54px" : "74px", height: compact ? "60px" : "90px",
    borderRadius: compact ? "9px" : "12px",
    background: isHot ? "linear-gradient(180deg, rgba(156,110,78,0.8), rgba(76,52,40,0.84))"
      : isCluster ? "linear-gradient(180deg, rgba(142,82,100,0.82), rgba(72,42,54,0.86))"
      : "linear-gradient(180deg, rgba(56,87,133,0.64), rgba(26,44,70,0.76))",
    border: isCluster ? "1px solid rgba(170,106,126,0.42)" : "1px solid rgba(120,141,166,0.3)",
    padding: compact ? "4px 0" : "6px 0 5px", justifySelf: "center",
  }}>
    <span style={{ fontSize: compact ? "9px" : "11px", color: "#c8d6e8", fontWeight: 800, letterSpacing: "0.04em", lineHeight: 1 }}>{parts.month}</span>
    <span style={{ fontSize: compact ? "16px" : isMultiDay ? "19px" : "20px", color: "#f2f7fd", lineHeight: 1,
      fontWeight: isMultiDay ? 760 : 800, fontVariantNumeric: "tabular-nums", letterSpacing: isMultiDay ? "-0.01em" : "0" }}>
      {dayRangeDisplay}
    </span>
    <span style={{ fontSize: compact ? "8px" : "10px", color: "#afc3db", fontWeight: 700, lineHeight: 1, letterSpacing: "0.03em" }}>{Number.isFinite(eventYear) ? eventYear : ""}</span>
    {!compact ? <span style={{ width: "46px", height: "1px", background: "rgba(196,216,238,0.18)", margin: "2px 0 1px", display: "block" }} /> : null}
    {!compact ? <span style={{ fontSize: "9px", color: "#bfd0e4", fontWeight: isMultiDay ? 650 : 700,
      letterSpacing: "0.03em", lineHeight: 1.05, textAlign: "center", padding: "0 6px" }}>{dowRangeDisplay}</span> : null}
  </span>;
}

export default function DiscoveryEventCard(props: DiscoveryEventCardProps) {
  const { e, index, selected, scheduled, isHot, isCluster, isFeatured, parts, isMultiDay, dayRangeDisplay, dowRangeDisplay, eventYear, visibleBadges, cityLabel, venueLine, signalAccent, marketSignal, relatedLine, hasRelatedMarketView, sameCityWeekCount, themeTags, externalUrl, classificationDisplayTags, matchedHotWeek, weekStart, matchedCluster, hoveredCardId, setHoveredCardId, focusedEventId, firstResultCardRef, onCardSelect, onToggleSelect, onHotWeek, onCluster, onRelated, onClassification, isClassificationActive } = props;
  const compact = props.variant === "compact";
  return (
              <article
                id={`event-card-${e.id}`}
                className={`ccc-workspace-event-card event-card${props.savedListCard ? ` saved-list-card ${compact ? "saved-list-card--compact" : "saved-list-card--detailed"}` : ""}`}
                key={e.id}
                ref={e.id === focusedEventId || (!focusedEventId && index === 0) ? firstResultCardRef : null}
                onMouseEnter={() => setHoveredCardId(e.id)}
                onMouseLeave={() => setHoveredCardId((prev) => (prev === e.id ? null : prev))}
                onClick={() => onCardSelect(e)}
                style={{
                  position: "relative",
                  borderTop: selected ? "1px solid rgba(144,178,218,0.56)" : "1px solid rgba(118,142,170,0.2)",
                  borderRight: selected ? "1px solid rgba(144,178,218,0.56)" : "1px solid rgba(118,142,170,0.2)",
                  borderBottom: selected ? "1px solid rgba(144,178,218,0.56)" : "1px solid rgba(118,142,170,0.2)",
                  borderLeft: scheduled ? "5px solid rgba(34,211,238,0.96)" : isHot ? "3px solid rgba(182,132,84,0.68)" : isCluster ? "3px solid rgba(160,86,104,0.64)" : "3px solid rgba(90,110,132,0.42)",
                  borderRadius: "14px",
                  background: `radial-gradient(78% 64% at 46% 50%, rgba(90,136,192,0.1) 0%, rgba(90,136,192,0.02) 54%, rgba(90,136,192,0) 82%), radial-gradient(90% 88% at 26% 18%, rgba(110,156,208,0.09) 0%, rgba(110,156,208,0.02) 42%, rgba(110,156,208,0) 70%), radial-gradient(110% 90% at 92% 92%, rgba(6,14,26,0.24) 0%, rgba(6,14,26,0.06) 52%, rgba(6,14,26,0) 74%), radial-gradient(85% 85% at 15% 10%, ${
                    isHot
                      ? "rgba(166,124,84,0.16)"
                    : isCluster
                        ? "rgba(152,84,102,0.16)"
                        : "rgba(101,131,168,0.09)"
                  } 0%, rgba(8,22,36,0.04) 42%, rgba(8,22,36,0) 70%), radial-gradient(70% 80% at 42% 52%, rgba(28,62,96,0.1) 0%, rgba(10,24,40,0.02) 56%, rgba(10,24,40,0) 82%), linear-gradient(132deg, rgba(14,30,50,0.22) 8%, rgba(9,23,39,0.03) 40%, rgba(8,20,36,0.16) 100%), linear-gradient(180deg, rgba(12,30,50,0.95) 0%, rgba(9,24,41,0.97) 100%)`,
                  padding: compact ? "8px 12px" : "14px 16px",
                  minHeight: compact ? "76px" : "148px",
                  height: "auto",
                  display: "grid",
                  gridTemplateColumns: compact ? "58px minmax(0, 1fr) 72px" : "150px minmax(0, 1fr) 318px",
                  columnGap: compact ? "12px" : "10px",
                  alignItems: compact ? "center" : "stretch",
                  overflow: "hidden",
                  transform: hoveredCardId === e.id ? "translateY(-1px)" : "translateY(0)",
                  transition: "transform 180ms ease-out, box-shadow 180ms ease-out, border-color 180ms ease-out, filter 180ms ease-out, background 180ms ease-out",
                  filter: hoveredCardId === e.id ? "brightness(1.03)" : "none",
                  animation: isHot ? "cccHotWeekShimmer 11s linear infinite" : isCluster ? "cccClusterShimmer 12.5s linear infinite" : undefined,
                  boxShadow: selected
                    ? "0 0 0 1px rgba(116,149,188,0.45), 0 10px 18px rgba(5,14,26,0.34), inset 0 1px 0 rgba(255,255,255,0.06)"
                    : hoveredCardId === e.id
                      ? "inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -12px 22px rgba(3,12,22,0.34), inset 0 0 24px rgba(60,105,168,0.07), 0 10px 18px rgba(4,15,29,0.34)"
                      : isFeatured
                      ? "inset 0 1px 0 rgba(255,255,255,0.04), inset 0 -8px 15px rgba(3,11,20,0.26), 0 7px 13px rgba(4,15,29,0.24)"
                      : "inset 0 1px 0 rgba(255,255,255,0.03), inset 0 -7px 12px rgba(3,11,20,0.22), 0 5px 10px rgba(4,15,29,0.2)",
                }}
              >
                {compact ? <>
                  <CardDateBlock {...{ parts, isMultiDay, dayRangeDisplay, dowRangeDisplay, eventYear, isHot, isCluster }} compact />
                  <div style={{ minWidth: 0, display: "grid", alignContent: "center", gap: "3px" }}>
                    <div style={{ color: "#fbfeff", fontSize: "15px", lineHeight: 1.2, fontWeight: 720, overflowWrap: "anywhere" }}>{e.title}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 8px", minWidth: 0, fontSize: "11px", lineHeight: 1.25 }}>
                      <span style={{ color: "#7fc1ff", fontWeight: 650 }}>{cityLabel || "Location TBD"}</span>
                      <span style={{ color: "rgba(172,192,214,0.74)" }}>{e.organizer || "Organizer TBD"}</span>
                    </div>
                  </div>
                  <div aria-hidden="true" />
                </> : <>
                {scheduled ? <span aria-hidden="true" style={{ position: "absolute", left: "1px", top: "14px", bottom: "14px", width: "15px", color: "#d7fcff", fontSize: "9px", fontWeight: 950, letterSpacing: "0.11em", writingMode: "vertical-rl", transform: "rotate(180deg)", textAlign: "center", textShadow: "0 1px 6px rgba(8,63,77,0.82)", zIndex: 2 }}>SCHEDULED</span> : null}
                <div style={{ borderRight: "1px solid rgba(108,128,152,0.013)", paddingRight: "8px", display: "grid", alignContent: "start", gap: "4px", minHeight: 0 }}>
                  <div
                    style={{
                      position: "absolute",
                      width: "100px",
                      height: "100px",
                      transform: "translate(-10px, -6px)",
                      pointerEvents: "none",
                      filter: "blur(16px)",
                      opacity: 0.42,
                      background:
                        isHot
                          ? "radial-gradient(circle, rgba(176,126,82,0.42) 0%, rgba(176,126,82,0) 72%)"
                          : isCluster
                            ? "radial-gradient(circle, rgba(154,77,96,0.38) 0%, rgba(154,77,96,0) 72%)"
                            : /canada/i.test(e.country)
                              ? "radial-gradient(circle, rgba(62,154,145,0.34) 0%, rgba(62,154,145,0) 72%)"
	                              : /investor|allocator/i.test(`${e.conferenceType} ${e.investmentFocus} ${e.targetAudience}`)
                                ? "radial-gradient(circle, rgba(92,132,189,0.34) 0%, rgba(92,132,189,0) 72%)"
                                : "radial-gradient(circle, rgba(101,130,172,0.28) 0%, rgba(101,130,172,0) 72%)",
                    }}
                  />
                  <CardDateBlock {...{ parts, isMultiDay, dayRangeDisplay, dowRangeDisplay, eventYear, isHot, isCluster }} />
                  <div style={{ display: "grid", gap: "6px", minHeight: "18px", alignContent: "flex-start", justifyItems: "center", justifySelf: "center", marginTop: "4px" }}>
                    {visibleBadges.map((badge, badgeIndex) => (
                      <button
                        key={`${e.id}-badge-${badge.label}-${badgeIndex}`}
                        type="button"
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (badge.label === "HOT WEEK") {
                            const hotWeekStart = matchedHotWeek?.weekStart || weekStart;
                            const hotWeekEnd =
                              matchedHotWeek?.weekEnd ||
                              new Date(new Date(`${hotWeekStart}T00:00:00Z`).getTime() + 6 * 86400000)
                                .toISOString()
                                .slice(0, 10);
                            onHotWeek(hotWeekStart, hotWeekEnd);
                            return;
                          }
                          if (badge.label === "CLUSTER") {
                            const clusterStart =
                              matchedCluster?.weekStart ||
                              new Date(new Date(`${e.startDate}T00:00:00Z`).getTime() - 2 * 86400000)
                                .toISOString()
                                .slice(0, 10);
                            const clusterEnd =
                              matchedCluster?.weekEnd ||
                              new Date(new Date(`${e.startDate}T00:00:00Z`).getTime() + 2 * 86400000)
                                .toISOString()
                                .slice(0, 10);
                            const clusterCity = matchedCluster?.label || cityLabel;
                            onCluster(clusterStart, clusterEnd, clusterCity);
                          }
                        }}
                        title={
                          badge.label === "HOT WEEK"
                            ? "Show all events in this hot week"
                            : badge.label === "CLUSTER"
                              ? "Show all events in this cluster"
                              : undefined
                        }
                        style={{
                          fontSize: "9px",
                          fontWeight: 800,
                          letterSpacing: "0.03em",
                          borderRadius: "999px",
                          padding: "3px 8px",
                          cursor: badge.label === "HOT WEEK" || badge.label === "CLUSTER" ? "pointer" : "default",
                          border:
                            badge.tone === "hot"
                              ? "1px solid rgba(186,127,86,0.58)"
                              : badge.tone === "cluster"
                                ? "1px solid rgba(181,91,111,0.62)"
                                : "1px solid rgba(120,131,154,0.5)",
                          color: badge.tone === "hot" ? "#f2cb97" : badge.tone === "cluster" ? "#ebb7c4" : "#c6d3e3",
                          background: badge.tone === "hot"
                            ? "rgba(151,95,48,0.28)"
                            : badge.tone === "cluster"
                              ? "rgba(142,56,78,0.28)"
                              : /canada/i.test(badge.label)
                                ? "rgba(32,132,126,0.3)"
                                : /west coast/i.test(badge.label)
                                  ? "rgba(144,96,66,0.3)"
                                  : "rgba(76,93,117,0.24)",
                          whiteSpace: "nowrap",
                          outline: "none",
                          textAlign: "center",
                          justifySelf: "center",
                        }}
                      >
                        {badge.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ minWidth: 0, minHeight: 0, display: "grid", gridTemplateRows: "auto auto auto auto auto", rowGap: "0px", alignContent: "center", paddingTop: "5px" }}>
                  <div
                    className="event-title"
                    style={{
                      fontSize: "22px",
                      lineHeight: 1.08,
                      color: "#fbfeff",
                      textShadow: "0 0 10px rgba(255,255,255,0.06)",
                      fontWeight: 720,
                      letterSpacing: "-0.004em",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {e.title}
                  </div>

                    <div style={{ marginTop: "6px", color: "#7fc1ff", fontSize: "19px", fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cityLabel || "Location TBD"}</div>
                  <div style={{ marginTop: "6px", color: "rgba(172,192,214,0.74)", fontSize: "15px", fontWeight: 520, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.organizer || "Organizer TBD"}</div>
                  {venueLine ? <div style={{ marginTop: "2px", color: "rgba(142,166,192,0.56)", fontSize: "13px", fontWeight: 450, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>⌂ {venueLine}</div> : null}
                  <div style={{ marginTop: "10px", color: "rgba(147,169,194,0.84)", fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 650, borderTop: "1px solid rgba(96,112,130,0.055)", paddingTop: "4px", display: "flex", alignItems: "center", gap: "7px" }}>
                    <span style={{ width: "2px", height: "12px", borderRadius: "2px", background: signalAccent }} />
                    <span>Market Signal</span>
                  </div>
                  <div style={{ color: isHot ? "#dcc4ac" : "#dde8f6", fontSize: "15px", lineHeight: 1.12, fontWeight: 650, display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <span style={{ display: "inline-flex", gap: "2px", flex: "0 0 auto" }}>
                      <span style={{ width: "3px", height: "10px", borderRadius: "2px", background: signalAccent, animation: "cccSignalPulse 1.8s ease-in-out infinite" }} />
                      <span style={{ width: "3px", height: "14px", borderRadius: "2px", background: signalAccent, opacity: 0.9, animation: "cccSignalPulse 1.8s ease-in-out .15s infinite" }} />
                      <span style={{ width: "3px", height: "11px", borderRadius: "2px", background: signalAccent, opacity: 0.82, animation: "cccSignalPulse 1.8s ease-in-out .3s infinite" }} />
                    </span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{marketSignal}</span>
                  </div>
                  {hasRelatedMarketView ? (
                    <button
                      type="button"
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRelated(weekStart, new Date(new Date(`${weekStart}T00:00:00Z`).getTime() + 6 * 86400000).toISOString().slice(0, 10), sameCityWeekCount > 0 ? cityLabel : undefined, sameCityWeekCount > 0 ? undefined : themeTags[0]);
                      }}
                      style={{
                        marginTop: "6px",
                        fontSize: "13px",
                        color: "rgba(166,190,218,0.86)",
                        lineHeight: 1.1,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        border: "none",
                        background: "transparent",
                        padding: 0,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                      title="View related events in market view"
                    >
                      {relatedLine} <span style={{ opacity: 0.85 }}>→</span>
                    </button>
                  ) : (
                    <div style={{ marginTop: "6px", fontSize: "13px", color: "rgba(156,178,202,0.72)", lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{relatedLine}</div>
                  )}
                </div>

                <button
                  type="button"
                  aria-label={selected ? "Deselect event" : "Select event"}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleSelect(e.id);
                  }}
                  style={{
                    position: "absolute",
                    top: "0",
                    right: "0",
                    width: "36px",
                    height: "36px",
                    borderRadius: "0 14px 0 14px",
                    border: "none",
                    background: selected
                      ? "linear-gradient(180deg, rgba(47,109,246,0.96), rgba(28,72,170,0.96))"
                      : "transparent",
                    color: selected ? "#ffffff" : "rgba(210,228,248,0.92)",
                    fontSize: "12px",
                    fontWeight: 900,
                    outline: selected ? "1.5px solid rgba(150,205,255,0.88)" : hoveredCardId === e.id ? "1px solid rgba(148,186,228,0.55)" : "1px solid rgba(116,146,182,0.38)",
                    outlineOffset: "-1px",
                    boxShadow: selected
                      ? "inset 1px -1px 0 rgba(255,255,255,0.06), 0 0 16px rgba(85,155,255,0.38)"
                      : hoveredCardId === e.id
                        ? "0 0 10px rgba(78,114,156,0.16)"
                        : "none",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    zIndex: 2,
                  }}
                >
                  {selected ? "✓" : "+"}
                </button>

                <div
                  style={{
                    borderLeft: "1px solid rgba(108,128,152,0.007)",
                    paddingLeft: "12px",
                    display: "grid",
                    gridTemplateRows: "auto 1fr auto",
                    alignContent: "stretch",
                    minHeight: 0,
                    overflow: "visible",
                    background: "transparent",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "8px" }}>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "nowrap" }}>
                      <a
                        href={externalUrl || "#"}
                        target={externalUrl ? "_blank" : undefined}
                        rel={externalUrl ? "noopener noreferrer" : undefined}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (externalUrl && externalUrl === normalizeExternalUrl(e.website || ""))
                            trackWebsiteActivity("official_link_open", { eventId: e.id });
                        }}
                        onMouseEnter={(event) => {
                          event.currentTarget.style.background = "rgba(194, 202, 214, 0.18)";
                          event.currentTarget.style.borderColor = "rgba(196,210,230,0.72)";
                          event.currentTarget.style.color = "#eef6ff";
                        }}
                        onMouseLeave={(event) => {
                          event.currentTarget.style.background = "rgba(8,22,48,0.72)";
                          event.currentTarget.style.borderColor = "rgba(120,170,245,0.72)";
                          event.currentTarget.style.color = "#dbeafe";
                        }}
                        style={{ height: "28px", borderRadius: "9px", border: "1.5px solid rgba(120,170,245,0.72)", background: "rgba(8,22,48,0.72)", color: "#dbeafe", padding: "0 12px", display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", fontSize: "10px", fontWeight: 900, letterSpacing: "0.02em", gap: "5px", whiteSpace: "nowrap", minWidth: "118px", opacity: externalUrl ? 1 : 0.65, transition: "all 180ms ease-out" }}
                      >
                        Event Link <span style={{ fontSize: "11px", opacity: 0.76 }}>↗</span>
                      </a>
                      <AddToCalendar compact showIcon title={e.title} startDate={e.startDate} endDate={e.endDate} location={[e.venue, e.city, e.state, e.country].filter(Boolean).join(", ")} url={externalUrl} description={buildDescription(e)} />
                    </div>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateRows: "auto auto",
                      rowGap: "6px",
                      minHeight: "24px",
                      marginTop: "8px",
                      marginBottom: "0",
                      alignSelf: "start",
                      justifyContent: "flex-start",
                    }}
                  >
                    <div style={{ width: "100%", fontSize: "10px", lineHeight: 1, textTransform: "uppercase", letterSpacing: "0.08em", color: "#bddcff", fontWeight: 800 }}>
                      Conference Classification
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "flex-start", alignContent: "flex-start" }}>
                      {classificationDisplayTags.map((tag, index) => {
                        const t = tag.label;
                        const isActive = isClassificationActive(tag.filterKey, t);
                        return (
                        <button
                          type="button"
                          key={`cc-${tag.filterKey}-${t}`}
                          aria-label={`Filter by ${tag.filterLabel}: ${t}`}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            onClassification(tag.filterKey, t);
                          }}
                          onMouseEnter={(event) => {
                            event.currentTarget.style.transform = "translateY(-1px)";
                            event.currentTarget.style.filter = "brightness(1.08)";
                            event.currentTarget.style.borderColor = "rgba(138,157,182,0.4)";
                          }}
                          onMouseLeave={(event) => {
                            event.currentTarget.style.transform = "translateY(0)";
                            event.currentTarget.style.filter = "none";
                            event.currentTarget.style.borderColor = isActive ? "rgba(147,197,253,0.68)" : "rgba(111,128,149,0.32)";
                          }}
                          onFocus={(event) => {
                            event.currentTarget.style.transform = "translateY(-1px)";
                            event.currentTarget.style.boxShadow = "0 0 0 2px rgba(147,197,253,0.32)";
                          }}
                          onBlur={(event) => {
                            event.currentTarget.style.transform = "translateY(0)";
                            event.currentTarget.style.boxShadow = isActive ? "0 0 0 1px rgba(147,197,253,0.22)" : "none";
                          }}
                          style={{
                            fontSize: "10px",
                            borderRadius: "999px",
                            border:
                              isActive
                                ? "1px solid rgba(147,197,253,0.68)"
                                : /institutional investors/i.test(t)
                                ? "1px solid rgba(108,145,192,0.38)"
                                : /mixed participation/i.test(t)
                                  ? "1px solid rgba(122,122,165,0.38)"
                                  : /family offices/i.test(t)
                                    ? "1px solid rgba(156,128,96,0.38)"
                                    : /private markets/i.test(t)
                                      ? "1px solid rgba(111,112,178,0.38)"
                                      : /industry networking/i.test(t)
                                        ? "1px solid rgba(88,146,146,0.36)"
                                        : /health/i.test(t)
                                          ? "1px solid rgba(96,158,122,0.36)"
                                          : "1px solid rgba(114,130,150,0.34)",
                            background:
                              index < 2
                                ? /institutional investors/i.test(t)
                                  ? "rgba(68,106,155,0.24)"
                                  : /mixed participation/i.test(t)
                                    ? "rgba(96,96,140,0.24)"
                                    : /family offices/i.test(t)
                                      ? "rgba(132,102,72,0.24)"
                                      : /private markets/i.test(t)
                                        ? "rgba(90,90,148,0.24)"
                                        : /industry networking/i.test(t)
                                          ? "rgba(64,122,122,0.24)"
                                          : /health/i.test(t)
                                            ? "rgba(72,132,98,0.24)"
                                            : "rgba(72,98,126,0.22)"
                                : "rgba(18,32,48,0.18)",
                            color: index < 2 ? "#c4d6eb" : "#adc2d9",
                            padding: "3px 9px",
                            fontWeight: 460,
                            whiteSpace: "nowrap",
                            transition: "all 150ms ease",
                            cursor: "pointer",
                            fontFamily: "inherit",
                            lineHeight: 1.2,
                            boxShadow: isActive ? "0 0 0 1px rgba(147,197,253,0.22)" : "none",
                          }}
                        >
                          {t}
                        </button>
                        );
                      })}
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "end", marginTop: "8px" }}>
                    <ContextHelpIcon
                      title="How to use event cards"
                      ariaLabel="Help: using event cards"
                      placement="top"
                      items={[
                        { label: "Select events", description: "Select one or more event cards first." },
                        { label: "Use the right control panel", description: "Choose Save Selected, Share Selected, or another available action from the right control panel." },
                        { label: "Verify details", description: "Use Event Link to open the official event page." },
                        { label: "Add to calendar", description: "Use Add to Calendar to add one event at a time." },
                      ]}
                    />
                  </div>
                </div>
                </>}
                {compact ? <button type="button" aria-label={selected ? `Deselect ${e.title}` : `Select ${e.title}`} aria-pressed={selected}
                  onClick={(event) => { event.stopPropagation(); onToggleSelect(e.id); }}
                  style={{ position: "absolute", top: 8, right: 10, width: 30, height: 30, borderRadius: 7, border: "1px solid rgba(148,186,228,0.55)", background: selected ? "#2f6df6" : "#10263a", color: "#fff", cursor: "pointer", fontSize: 16, zIndex: 2 }}>
                  {selected ? "✓" : "+"}
                </button> : null}
                {props.onToggleExpanded ? <button type="button" className="saved-list-expand" aria-label={`${compact ? "Expand" : "Collapse"} ${e.title}`} aria-expanded={!compact}
                  onClick={(event) => { event.stopPropagation(); props.onToggleExpanded?.(); }}
                  style={{ position: "absolute", top: compact ? "calc(50% + 16px)" : "50%", right: 9, transform: "translateY(-50%)", width: 32, height: 30, border: 0, padding: 0, background: "transparent", color: "#8fcbdc", cursor: "pointer", zIndex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <span aria-hidden="true" style={{ fontSize: 17, lineHeight: 1, transform: compact ? undefined : "rotate(-90deg)" }}>›</span>
                </button> : null}
              </article>
  );
}
