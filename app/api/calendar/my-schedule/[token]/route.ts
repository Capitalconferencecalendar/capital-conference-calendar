import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../../../../../lib/supabase/config";
import { getApprovedEventsByIds } from "../../../../../lib/discoveryDataset";
import { buildScheduleCalendarExport } from "../../../../../lib/scheduleCalendarExport";

const headers = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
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

    const ids = data.flatMap((row: { event_id: string | null }) => row.event_id ? [row.event_id] : []);
    const events = await getApprovedEventsByIds(ids);
    const { content } = buildScheduleCalendarExport(events, "My Event Schedule");
    return new Response(content, {
      status: 200,
      headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="my-event-schedule.ics"' },
    });
  } catch {
    return new Response("Calendar feed unavailable.", { status: 503, headers });
  }
}
