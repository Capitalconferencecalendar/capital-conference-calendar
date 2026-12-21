import "server-only";

import type { DiscoveryEvent } from "./discoveryDataset";
import { approvedOfficialDestination, type CalendarEventLinks } from "./calendarLinkTracking";
import { calendarServiceClient } from "./calendarFeedServer";

type FeedType = "schedule" | "list" | "filtered";
type LinkRow = { link_id: string; event_id: string; destination_type: "ccc" | "official" };

function trackingOrigin(request: Request) {
  const configured = process.env.NEXT_PUBLIC_CALENDAR_ORIGIN;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "https:") throw new Error("Invalid calendar origin");
    return url.origin;
  }
  return new URL(request.url).origin;
}

export async function calendarEventLinks(
  request: Request, feedType: FeedType, feedId: string, events: DiscoveryEvent[],
): Promise<CalendarEventLinks | undefined> {
  if (!events.length) return new Map();
  try {
    const client = calendarServiceClient();
    if (!client) return undefined;
    const origin = trackingOrigin(request);
    const links: CalendarEventLinks = new Map();
    for (let offset = 0; offset < events.length; offset += 500) {
      const batch = events.slice(offset, offset + 500);
      const officialIds = batch.filter((event) => approvedOfficialDestination(event.website)).map((event) => event.id);
      const { data, error } = await client.rpc("ensure_calendar_event_links", {
        p_feed_type: feedType,
        p_feed_id: feedId,
        p_event_ids: batch.map((event) => event.id),
        p_official_ids: officialIds,
      });
      if (error) {
        console.error("Calendar link allocation failed", { code: error.code, feedType });
        return undefined;
      }
      const rows = (data || []) as LinkRow[];
      if (rows.length !== batch.length + officialIds.length) {
        console.error("Calendar link allocation incomplete", { feedType });
        return undefined;
      }
      for (const row of rows) {
        const current = links.get(row.event_id) || {};
        current[row.destination_type] = `${origin}/api/calendar/go/${row.link_id}`;
        links.set(row.event_id, current);
      }
    }
    return links;
  } catch {
    console.error("Calendar link allocation failed", { feedType });
    return undefined;
  }
}

export async function recordCalendarLinkVisit(linkId: string, classification: string) {
  const client = calendarServiceClient();
  if (!client) return;
  try {
    const { error } = await client.rpc("record_calendar_link_request", {
      p_link_id: linkId, p_classification: classification,
    });
    if (error) console.error("Calendar link telemetry failed", { code: error.code });
  } catch {
    console.error("Calendar link telemetry failed");
  }
}
