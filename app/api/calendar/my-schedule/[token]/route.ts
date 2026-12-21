import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { getSupabaseConfig } from "../../../../../lib/supabase/config";
import { getApprovedEventsByIds } from "../../../../../lib/discoveryDataset";
import { buildScheduleCalendarExport } from "../../../../../lib/scheduleCalendarExport";
import { recordCalendarDelivery } from "../../../../../lib/calendarFeedServer";
import { calendarEventLinks } from "../../../../../lib/calendarLinkServer";

const headers = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const started = Date.now();
  let feedId: string | undefined;
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404, headers });
  const config = getSupabaseConfig();
  if (!config) return new Response("Calendar feed unavailable.", { status: 503, headers });

  try {
    const client = createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.rpc("my_schedule_feed_event_ids", { p_token: token });
    if (error) throw error;
    if (!data?.length) return new Response(null, { status: 404, headers });

    feedId = data[0].feed_id as string | undefined;
    const ids = data.flatMap((row: { event_id: string | null }) => row.event_id ? [row.event_id] : []);
    const events = await getApprovedEventsByIds(ids);
    const links = feedId ? await calendarEventLinks(request, "schedule", feedId, events) : undefined;
    const { content, eventCount } = buildScheduleCalendarExport(events, "My Event Schedule", new Date(), "My Schedule", links);
    if (feedId) {
      const id = feedId;
      after(() => recordCalendarDelivery("schedule", id, true, "200", eventCount, Date.now() - started));
    }
    return new Response(content, {
      status: 200,
      headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="my-event-schedule.ics"' },
    });
  } catch {
    if (feedId) {
      const id = feedId;
      after(() => recordCalendarDelivery("schedule", id, false, "503", 0, Date.now() - started));
    }
    return new Response("Calendar feed unavailable.", { status: 503, headers });
  }
}
