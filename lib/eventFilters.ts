import type { DiscoveryEvent, DiscoveryQuery } from "./discoveryDataset";

function splitCsv(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function hasAnyMatch(values: string[], candidates: string[]) {
  return values.length === 0 || values.some((value) => candidates.includes(value));
}

function hasSelectedFilterMatches(values: string[], candidates: string[]) {
  return values.length > 0 && values.some((value) => candidates.includes(value));
}

export function filterEvents<T extends DiscoveryEvent>(events: T[], query: DiscoveryQuery, today = new Date()) {
  const todayTime = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = query.dateRange === "next30" ? 30 : query.dateRange === "next60" ? 60 : query.dateRange === "next90" ? 90 : 3650;
  const maxTime = todayTime + days * 86400000;
  const hasExplicitDateWindow = Boolean(query.fromDate || query.toDate);
  const futureOnly = (query.dateRange || "all") === "all" && !hasExplicitDateWindow;
  const search = (query.q || "").trim().toLowerCase();
  const ids = new Set(query.eventIds || []);
  const useOrFilters = query.filterMode === "or";

  return events.filter((event) => {
    if (query.eventIdsOnly) {
      return ids.has(event.id);
    }
    const startTime = new Date(`${event.startDate}T00:00:00Z`).getTime();
    if (!Number.isFinite(startTime)) return false;
    if (query.dateRange && query.dateRange !== "all" && (startTime < todayTime || startTime > maxTime)) return false;
    if (futureOnly && startTime < todayTime) return false;
    if (query.fromDate && event.startDate < query.fromDate) return false;
    if (query.toDate && event.startDate > query.toDate) return false;

    const conferenceTypeCandidates = splitCsv(event.conferenceType || "");
    const industryCandidates = splitCsv(event.industry || "");
    const investmentFocusCandidates = splitCsv(event.investmentFocus || "");
    const targetAudienceCandidates = splitCsv(event.targetAudience || "");
    const companyParticipantCandidates = splitCsv(event.companyParticipants || "");
    const eventFeatureCandidates = splitCsv(event.eventFeatures || "");
    const accessModelCandidates = splitCsv(event.accessModel || "");
    const marketCapCandidates = splitCsv(event.marketCap || "");
    const cityLabel = [event.city, event.state].filter(Boolean).join(", ");
    const selectedLocationGroups = [
      query.country || [],
      query.region || [],
      query.state || [],
      query.cities || [],
    ];
    const hasSelectedLocationFilters = selectedLocationGroups.some((values) => values.length > 0);
    const matchesAnySelectedLocation =
      !hasSelectedLocationFilters ||
      hasSelectedFilterMatches(query.country || [], [event.country]) ||
      hasSelectedFilterMatches(query.region || [], [event.region]) ||
      hasSelectedFilterMatches(query.state || [], [event.state]) ||
      hasSelectedFilterMatches(query.cities || [], [cityLabel]);

    if (useOrFilters) {
      const selectedFilterGroups = [
        query.country || [],
        query.region || [],
        query.state || [],
        query.cities || [],
        query.conferenceType || [],
        query.issuerParticipation || [],
        query.targetAudience || [],
        query.companyParticipants || [],
        query.eventFeatures || [],
        query.accessModel || [],
        query.marketCap || [],
        query.organizer || [],
        query.marketFocus || [],
        query.sectorThemes || [],
        query.publicCompanySectors || [],
      ];
      const hasSelectedFilters = selectedFilterGroups.some((values) => values.length > 0);
      const matchesAnySelectedFilter =
        !hasSelectedFilters ||
        hasSelectedFilterMatches(query.country || [], [event.country]) ||
        hasSelectedFilterMatches(query.region || [], [event.region]) ||
        hasSelectedFilterMatches(query.state || [], [event.state]) ||
        hasSelectedFilterMatches(query.cities || [], [cityLabel]) ||
        hasSelectedFilterMatches(query.conferenceType || [], conferenceTypeCandidates) ||
        hasSelectedFilterMatches(query.issuerParticipation || [], companyParticipantCandidates) ||
        hasSelectedFilterMatches(query.targetAudience || [], targetAudienceCandidates) ||
        hasSelectedFilterMatches(query.companyParticipants || [], companyParticipantCandidates) ||
        hasSelectedFilterMatches(query.eventFeatures || [], eventFeatureCandidates) ||
        hasSelectedFilterMatches(query.accessModel || [], accessModelCandidates) ||
        hasSelectedFilterMatches(query.marketCap || [], marketCapCandidates) ||
        hasSelectedFilterMatches(query.organizer || [], [event.organizer]) ||
        hasSelectedFilterMatches(query.marketFocus || [], investmentFocusCandidates) ||
        hasSelectedFilterMatches(query.publicCompanySectors || [], industryCandidates) ||
        hasSelectedFilterMatches(query.sectorThemes || [], industryCandidates);
      if (!matchesAnySelectedFilter) return false;
    } else {
      if (!matchesAnySelectedLocation) return false;
      if (!hasAnyMatch(query.conferenceType || [], conferenceTypeCandidates)) return false;
      if (!hasAnyMatch(query.issuerParticipation || [], companyParticipantCandidates)) return false;
      if (!hasAnyMatch(query.targetAudience || [], targetAudienceCandidates)) return false;
      if (!hasAnyMatch(query.companyParticipants || [], companyParticipantCandidates)) return false;
      if (!hasAnyMatch(query.eventFeatures || [], eventFeatureCandidates)) return false;
      if (!hasAnyMatch(query.accessModel || [], accessModelCandidates)) return false;
      if (!hasAnyMatch(query.marketCap || [], marketCapCandidates)) return false;
      if (!hasAnyMatch(query.organizer || [], [event.organizer])) return false;
      if (!hasAnyMatch(query.marketFocus || [], investmentFocusCandidates)) return false;
      if (!hasAnyMatch(query.publicCompanySectors || [], industryCandidates)) return false;
      if (!hasAnyMatch(query.sectorThemes || [], industryCandidates)) return false;
    }
    if (ids.size && !ids.has(event.id)) return false;
    if (!search) return true;
    return [event.title, event.organizer, event.city, event.state, event.conferenceType, event.industry, event.investmentFocus, event.targetAudience, event.companyParticipants, event.eventFeatures, event.accessModel, event.marketCap, event.format]
      .join(" ")
      .toLowerCase()
      .includes(search);
  }).sort((a, b) => {
    if (query.sort === "city") return [a.city, a.startDate, a.title].join("|").localeCompare([b.city, b.startDate, b.title].join("|"));
    return a.startDate === b.startDate ? a.title.localeCompare(b.title) : a.startDate.localeCompare(b.startDate);
  });
}
