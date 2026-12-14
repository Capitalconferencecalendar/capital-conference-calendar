import { NextRequest } from "next/server";
import { parseDiscoveryFilters } from "../../../lib/calendarFilterContract";
import { buildFilteredCalendar } from "../../../lib/calendarIcs";
import { getApprovedFilteredEvents } from "../../../lib/discoveryDataset";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  let query;
  try {
    query = parseDiscoveryFilters(params, true);
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Invalid calendar filter.", { status: 400 });
  }
  try {
    const events = await getApprovedFilteredEvents(query);
    const name = params.get("name")?.trim() || "Capital Conference Calendar";
    return new Response(buildFilteredCalendar(events, query, name), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="capital-conference-calendar.ics"',
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Calendar feed generation failed", error);
    return new Response("Calendar feed unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
