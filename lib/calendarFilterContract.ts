import type { DiscoveryQuery } from "./discoveryDataset";

const multiKeys = {
  country: "country", region: "region", state: "state", city: "cities",
  industry: "sectorThemes", sectorTheme: "sectorThemes",
  publicCompanySector: "publicCompanySectors", conferenceType: "conferenceType",
  issuerParticipation: "issuerParticipation", targetAudience: "targetAudience",
  companyParticipants: "companyParticipants", eventFeatures: "eventFeatures",
  accessModel: "accessModel", marketCap: "marketCap", organizer: "organizer",
  investmentFocus: "marketFocus", marketFocus: "marketFocus",
} as const;

const feedKeys = new Set([...Object.keys(multiKeys), "q", "dateRange", "fromDate", "toDate", "from", "to", "filterMode", "name", "feedKey"]);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export type CalendarSavedView = {
  name: string;
  filters: DiscoveryQuery;
  filter_mode: "and" | "or";
  search_query: string | null;
  from_date: string | null;
  to_date: string | null;
};

export function savedCalendarParams(view: CalendarSavedView): URLSearchParams {
  if (!view.filters || typeof view.filters !== "object" || Array.isArray(view.filters) ||
      !["and", "or"].includes(view.filter_mode)) throw new Error("Invalid saved filters.");
  for (const key of Object.values(multiKeys)) {
    const values = view.filters[key];
    if (values !== undefined && (!Array.isArray(values) || values.some(value => typeof value !== "string"))) {
      throw new Error("Invalid saved filter values.");
    }
  }
  return calendarFilterParams({
    ...view.filters, q: view.search_query || "", filterMode: view.filter_mode,
    fromDate: view.from_date || "", toDate: view.to_date || "",
  });
}

function validDate(date: string): boolean {
  if (!datePattern.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function parseDiscoveryFilters(params: URLSearchParams, strict = false): DiscoveryQuery {
  if (strict) {
    for (const key of params.keys()) {
      if (!feedKeys.has(key)) throw new Error(`Unsupported calendar filter: ${key}`);
    }
  }
  const dateRange = params.get("dateRange") || "all";
  if (!["all", "next30", "next60", "next90"].includes(dateRange)) throw new Error("Invalid date range.");
  const filterMode = params.get("filterMode") || "and";
  if (filterMode !== "and" && filterMode !== "or") throw new Error("Invalid filter mode.");
  const fromDate = params.get("fromDate") || params.get("from") || "";
  const toDate = params.get("toDate") || params.get("to") || "";
  if ([fromDate, toDate].some((date) => date && !validDate(date))) {
    throw new Error("Invalid calendar date.");
  }
  const query: DiscoveryQuery = { q: params.get("q")?.trim() || "", dateRange: dateRange as DiscoveryQuery["dateRange"], fromDate, toDate, filterMode };
  for (const [urlKey, queryKey] of Object.entries(multiKeys)) {
    const values = params.getAll(urlKey).map((value) => value.trim()).filter(Boolean);
    if (values.length) {
      const key = queryKey as keyof DiscoveryQuery;
      (query as Record<string, unknown>)[key] = [...((query as Record<string, string[]>)[key] || []), ...values];
    }
  }
  return query;
}

export function calendarFilterParams(query: DiscoveryQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set("q", query.q.trim());
  if (query.dateRange && query.dateRange !== "all") params.set("dateRange", query.dateRange);
  if (query.fromDate) params.set("fromDate", query.fromDate);
  if (query.toDate) params.set("toDate", query.toDate);
  if (query.filterMode === "or") params.set("filterMode", "or");
  const canonicalKeys: [keyof DiscoveryQuery, string][] = [
    ["country", "country"], ["region", "region"], ["state", "state"], ["cities", "city"],
    ["sectorThemes", "industry"], ["publicCompanySectors", "publicCompanySector"],
    ["conferenceType", "conferenceType"], ["issuerParticipation", "issuerParticipation"],
    ["targetAudience", "targetAudience"], ["companyParticipants", "companyParticipants"],
    ["eventFeatures", "eventFeatures"], ["accessModel", "accessModel"], ["marketCap", "marketCap"],
    ["organizer", "organizer"], ["marketFocus", "investmentFocus"],
  ];
  for (const [field, key] of canonicalKeys) {
    const values = query[field];
    if (Array.isArray(values)) for (const value of [...new Set(values)].sort()) params.append(key, value);
  }
  return params;
}
