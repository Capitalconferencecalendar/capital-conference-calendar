import { after } from "next/server";
import { calendarServiceClient } from "../../../../../lib/calendarFeedServer";
import { recordCalendarLinkVisit } from "../../../../../lib/calendarLinkServer";
import { approvedOfficialDestination, classifyCalendarLinkRequest } from "../../../../../lib/calendarLinkTracking";
import { getApprovedScheduleDetailsByIds } from "../../../../../lib/discoveryDataset";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};
const notFound = () => new Response(null, { status: 404, headers });
type Context = { params: Promise<{ id: string }> };

async function redirectTracked(request: Request, context: Context) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return notFound();
  const client = calendarServiceClient();
  if (!client) return new Response("Link unavailable.", { status: 503, headers });
  const { data, error } = await client.rpc("resolve_calendar_event_link", { p_link_id: id });
  if (error) return new Response("Link unavailable.", { status: 503, headers });
  const link = (data as { link_id: string; event_id: string; destination_type: "ccc" | "official" }[] | null)?.[0];
  if (!link) return notFound();

  try {
    const event = (await getApprovedScheduleDetailsByIds([link.event_id]))[0];
    if (!event) return notFound();
    const destination = link.destination_type === "ccc"
      ? `/discovery?eventId=${encodeURIComponent(event.id)}`
      : approvedOfficialDestination(event.website);
    if (!destination) return notFound();
    after(() => recordCalendarLinkVisit(link.link_id, classifyCalendarLinkRequest(request)));
    return new Response(null, { status: 302, headers: { ...headers, Location: destination } });
  } catch {
    return new Response("Link unavailable.", { status: 503, headers });
  }
}

export async function GET(request: Request, context: Context) { return redirectTracked(request, context); }
export async function HEAD(request: Request, context: Context) { return redirectTracked(request, context); }
