import { savedCalendarParams, type CalendarSavedView } from "./calendarFilterContract.ts";

export type FilteredFeed = {
  feed_id: string;
  feed_name: string;
  filters: { queryString?: string; savedViewId?: string | null };
};

export type CalendarAssociation = {
  user_id: string;
  saved_view_id: string | null;
  saved_views: (CalendarSavedView & { id: string; user_id: string }) | null;
};

export async function resolveCalendarSource(
  feed: FilteredFeed,
  loadAssociation: (id: string) => Promise<CalendarAssociation | null>,
) {
  const { savedViewId, queryString } = feed.filters;
  // Only an explicit null denotes a new independent snapshot. Older feeds
  // stored queryString for both kinds, so absence of a marker is ambiguous.
  if (savedViewId !== null) {
    const row = await loadAssociation(feed.feed_id);
    if (!row || (savedViewId !== undefined && savedViewId !== row.saved_view_id)) return null;
    if (row.saved_view_id !== null) {
      const view = row.saved_views;
      if (!view || view.id !== row.saved_view_id || view.user_id !== row.user_id) return null;
      return { name: view.name, params: savedCalendarParams(view), linkedFeedId: feed.feed_id };
    }
  }
  if (typeof queryString !== "string") return null;
  return { name: feed.feed_name, params: new URLSearchParams(queryString), linkedFeedId: undefined };
}
