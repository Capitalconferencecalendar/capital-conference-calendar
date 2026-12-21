export const websiteActions = [
  "sign_in", "visit_discovery", "visit_market_intel", "visit_workspace",
  "schedule_add", "schedule_remove", "list_create", "list_delete",
  "list_membership_add", "list_membership_remove", "filter_set_create",
  "filter_set_update", "filter_set_delete", "conference_details_open",
  "official_link_open", "search_used", "filter_used",
] as const;

export type WebsiteAction = (typeof websiteActions)[number];
export const filterCategories = [
  "date", "location", "classification", "audience", "access",
  "organizer", "investment", "quick_feed", "multiple", "reset",
] as const;
export type FilterCategory = (typeof filterCategories)[number];
type FilterShape = Record<string, unknown>;

export function activityFilterCategory(filters: FilterShape, fromDate = "", toDate = ""): FilterCategory {
  const active = (keys: string[]) => keys.some((key) => Array.isArray(filters[key]) && (filters[key] as unknown[]).length > 0);
  const categories: FilterCategory[] = [];
  if (filters.dateRange !== "all" || fromDate || toDate) categories.push("date");
  if (active(["country", "region", "state", "cities"])) categories.push("location");
  if (active(["sectorThemes", "publicCompanySectors", "conferenceType"])) categories.push("classification");
  if (active(["targetAudience", "companyParticipants"])) categories.push("audience");
  if (active(["accessModel"])) categories.push("access");
  if (active(["organizer"])) categories.push("organizer");
  if (active(["marketFocus", "marketCap"])) categories.push("investment");
  return categories.length === 0 ? "reset" : categories.length === 1 ? categories[0] : "multiple";
}
export type WebsiteActivityInput = {
  action: WebsiteAction;
  eventId?: string;
  listId?: string;
  savedViewId?: string;
  category?: FilterCategory;
};

export function validateWebsiteActivity(value: unknown): WebsiteActivityInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !["action", "eventId", "listId", "savedViewId", "category"].includes(key))) return null;
  if (!websiteActions.includes(row.action as WebsiteAction)) return null;
  if (row.eventId !== undefined && (typeof row.eventId !== "string" || !/^rec[A-Za-z0-9]{14}$/.test(row.eventId))) return null;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (row.listId !== undefined && (typeof row.listId !== "string" || !uuid.test(row.listId))) return null;
  if (row.savedViewId !== undefined && (typeof row.savedViewId !== "string" || !uuid.test(row.savedViewId))) return null;
  if (row.category !== undefined && !filterCategories.includes(row.category as FilterCategory)) return null;
  const action = row.action as WebsiteAction;
  if (["schedule_add", "schedule_remove", "list_membership_add", "list_membership_remove", "conference_details_open", "official_link_open"].includes(action) && !row.eventId) return null;
  if (["list_create", "list_delete", "list_membership_add", "list_membership_remove"].includes(action) && !row.listId) return null;
  if (["filter_set_create", "filter_set_update", "filter_set_delete"].includes(action) && !row.savedViewId) return null;
  if (action === "filter_used" && !row.category) return null;
  return row as WebsiteActivityInput;
}
