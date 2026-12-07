import type { DiscoveryEvent } from "./discoveryDataset";
import type { CardTag } from "../app/components/platform/DiscoveryEventCard";

export function uniqueTrackedEventIds(lists: { eventIds: string[] }[]) {
  return [...new Set(lists.flatMap((list) => list.eventIds))].sort();
}

export function discoveryCardTags(event: DiscoveryEvent): CardTag[] {
  const split = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
  const themes = split(event.industry || "");
  const focuses = split(event.investmentFocus || "");
  const features = split(event.eventFeatures || "").filter((feature) =>
    ["Company Presentations", "1x1 Meetings", "Partnering / Deal-Making"].some((allowed) => allowed.toLowerCase() === feature.toLowerCase()));
  const tags: CardTag[] = [
    { label: (event.conferenceType || "").trim(), filterKey: "conferenceType", filterLabel: "Conference Type" },
    ...themes.slice(0, 2).map((label) => ({ label, filterKey: "sectorThemes" as const, filterLabel: "Industry" })),
    ...focuses.slice(0, 2).map((label) => ({ label, filterKey: "marketFocus" as const, filterLabel: "Investment Focus" })),
    ...features.map((label) => ({ label, filterKey: "eventFeatures" as const, filterLabel: "Event Features" })),
  ];
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const normalized = tag.label.toLowerCase();
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).slice(0, 4);
}

export function toDateRangeParts(startDate: string, endDate: string) {
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${(endDate || startDate)}T00:00:00`);
  if (Number.isNaN(s.getTime())) return { month: "TBD", dayRange: "", dowRange: "" };
  const sm = s.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const sd = s.getDate();
  const ed = Number.isNaN(e.getTime()) ? sd : e.getDate();
  const sdow = s.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  const edow = Number.isNaN(e.getTime()) ? sdow : e.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  return { month: sm, dayRange: sd === ed ? String(sd) : `${sd}–${ed}`, dowRange: sdow === edow ? sdow : `${sdow}–${edow}` };
}

export function buildDescription(e: DiscoveryEvent) {
  return [
    e.organizer ? `Organizer: ${e.organizer}` : "",
    e.conferenceType ? `Conference Type: ${e.conferenceType}` : "",
    e.investmentFocus ? `Investment Focus: ${e.investmentFocus}` : "",
    e.companyParticipants ? `Company Participants: ${e.companyParticipants}` : "",
    e.eventFeatures ? `Event Features: ${e.eventFeatures}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function normalizeExternalUrl(raw: string) {
  const value = (raw || "").trim();
  if (!value) return "";

  const parts = value
    .split(/[\s,|]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const direct = parts.find((p) => /^https?:\/\//i.test(p) || /^www\./i.test(p));
  const matched =
    direct ||
    value.match(/https?:\/\/[^\s,|)]+/i)?.[0] ||
    value.match(/www\.[^\s,|)]+/i)?.[0] ||
    "";

  const candidate = matched.replace(/[).,;]+$/g, "");
  if (!candidate) return "";
  if (/^https?:\/\//i.test(candidate)) return candidate;
  if (/^www\./i.test(candidate)) return `https://${candidate}`;
  return "";
}

export function buildEventLink(e: DiscoveryEvent) {
  const normalizedWebsite = normalizeExternalUrl(e.website || "");
  if (normalizedWebsite) return normalizedWebsite;
  const normalizedSource = normalizeExternalUrl(e.sourcePage || "");
  if (normalizedSource) return normalizedSource;
  const query = [e.title, e.organizer, [e.city, e.state].filter(Boolean).join(", ")].filter(Boolean).join(" ");
  if (!query) return "";
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}
