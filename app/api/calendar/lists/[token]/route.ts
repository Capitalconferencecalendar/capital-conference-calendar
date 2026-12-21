import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { calendarResponseHeaders, recordCalendarDelivery } from "../../../../../lib/calendarFeedServer";
import { getApprovedEventsByIds } from "../../../../../lib/discoveryDataset";
import { buildScheduleCalendarExport } from "../../../../../lib/scheduleCalendarExport";
import { calendarEventLinks } from "../../../../../lib/calendarLinkServer";
import { getSupabaseConfig } from "../../../../../lib/supabase/config";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404, headers: calendarResponseHeaders });
  const config = getSupabaseConfig();
  if (!config) return new Response("Calendar feed unavailable.", { status: 503, headers: calendarResponseHeaders });

  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.rpc("list_calendar_feed_events", { p_token: token });
  if (error) return new Response("Calendar feed unavailable.", { status: 503, headers: calendarResponseHeaders });
  if (!data?.length) return new Response(null, { status: 404, headers: calendarResponseHeaders });

  const feedId = data[0].feed_id as string;
  const started = Date.now();
  try {
    const ids = data.flatMap((row: { event_id: string | null }) => row.event_id ? [row.event_id] : []);
    const events = await getApprovedEventsByIds(ids);
    const links = await calendarEventLinks(request, "list", feedId, events);
    const { content, eventCount } = buildScheduleCalendarExport(events, data[0].feed_name, new Date(), "List", links);
    after(() => recordCalendarDelivery("list", feedId, true, "200", eventCount, Date.now() - started));
    return new Response(content, {
      headers: { ...calendarResponseHeaders, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="ccc-list.ics"' },
    });
  } catch {
    after(() => recordCalendarDelivery("list", feedId, false, "503", 0, Date.now() - started));
    return new Response("Calendar feed unavailable.", { status: 503, headers: calendarResponseHeaders });
  }
}
