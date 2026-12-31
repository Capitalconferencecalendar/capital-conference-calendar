import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { calendarResponseHeaders, calendarServiceClient, recordCalendarDelivery, sameCalendarOrigin } from "../../../../../lib/calendarFeedServer";
import { parseDiscoveryFilters, savedCalendarParams, type CalendarSavedView } from "../../../../../lib/calendarFilterContract";
import { buildFilteredCalendar } from "../../../../../lib/calendarIcs";
import { calendarEventLinks } from "../../../../../lib/calendarLinkServer";
import { getApprovedFilteredEvents } from "../../../../../lib/discoveryDataset";
import { getSupabaseConfig } from "../../../../../lib/supabase/config";
import { createSupabaseServerClient } from "../../../../../lib/supabase/server";

type Context = { params: Promise<{ token: string }> };
const errorResponse = (message: string, status: number) => new Response(message, { status, headers: calendarResponseHeaders });

// The token RPC has already checked suspension and revocation. Recheck the actual
// relationship and both owners; the JSON marker alone never authorizes a view.
async function currentView(feedId: string, viewId: string) {
  const service = calendarServiceClient();
  if (!service) throw new Error("Calendar lookup unavailable.");
  const { data, error } = await service.from("calendar_feeds")
    .select("user_id,saved_views!inner(user_id,name,filters,filter_mode,search_query,from_date,to_date)")
    .eq("id", feedId).eq("feed_type", "filtered").eq("saved_view_id", viewId)
    .is("revoked_at", null)
    .maybeSingle<{ user_id: string; saved_views: CalendarSavedView & { user_id: string } }>();
  if (error) throw new Error("Calendar lookup unavailable.");
  return data?.user_id && data.user_id === data.saved_views?.user_id ? data.saved_views : null;
}

export async function GET(request: Request, context: Context) {
  const { token } = await context.params;
  if (!/^[0-9a-f]{64}$/.test(token)) return errorResponse("Not found.", 404);
  const config = getSupabaseConfig();
  if (!config) return errorResponse("Calendar feed unavailable.", 503);
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.rpc("resolve_calendar_feed", { p_token: token });
  if (error) return errorResponse("Calendar feed unavailable.", 503);
  const feed = data?.[0] as { feed_id: string; filters: { queryString?: string; savedViewId?: string }; feed_name: string } | undefined;
  if (!feed) return errorResponse("Not found.", 404);

  const started = Date.now();
  try {
    let params: URLSearchParams;
    let name = feed.feed_name;
    if ("savedViewId" in feed.filters) {
      const view = feed.filters.savedViewId && await currentView(feed.feed_id, feed.filters.savedViewId);
      if (!view) return errorResponse("Not found.", 404);
      name = view.name;
      params = savedCalendarParams(view);
    } else {
      if (typeof feed.filters.queryString !== "string") return errorResponse("Not found.", 404);
      params = new URLSearchParams(feed.filters.queryString);
    }
    const query = parseDiscoveryFilters(params, true);
    const events = await getApprovedFilteredEvents(query);
    const links = await calendarEventLinks(request, "filtered", feed.feed_id, events);
    const content = buildFilteredCalendar(events, query, name, new Date(), links, feed.filters.savedViewId ? feed.feed_id : undefined);
    after(() => recordCalendarDelivery("filtered", feed.feed_id, true, "200", events.length, Date.now() - started));
    return new Response(content, {
      headers: { ...calendarResponseHeaders, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="capital-conference-calendar.ics"' },
    });
  } catch {
    after(() => recordCalendarDelivery("filtered", feed.feed_id, false, "503", 0, Date.now() - started));
    return errorResponse("Calendar feed unavailable.", 503);
  }
}

async function manage(request: Request, context: Context, rotate: boolean) {
  if (!sameCalendarOrigin(request)) return errorResponse("Invalid request origin.", 403);
  const { token: id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorResponse("Not found.", 404);
  const client = await createSupabaseServerClient();
  if (!client) return errorResponse("Calendar feeds are unavailable.", 503);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return errorResponse("Sign in to manage a calendar feed.", 401);
  const { data: current, error: readError } = await client.from("calendar_feeds")
    .select("id,revoked_at").eq("id", id).eq("user_id", auth.user.id).maybeSingle();
  if (readError) return errorResponse("Calendar feed unavailable.", 503);
  if (!current || current.revoked_at) return errorResponse("Not found.", 404);
  const values = rotate
    ? { token: randomBytes(32).toString("hex"), rotated_at: new Date().toISOString() }
    : { revoked_at: new Date().toISOString() };
  const { data, error } = await client.from("calendar_feeds").update(values)
    .eq("id", id).eq("user_id", auth.user.id).is("revoked_at", null)
    .select("id,token").maybeSingle();
  if (error || !data) return errorResponse("Calendar feed could not be updated.", 503);
  return Response.json(rotate ? { id, path: `/api/calendar/feeds/${data.token}` } : { id, revoked: true }, { headers: calendarResponseHeaders });
}

export async function PUT(request: Request, context: Context) { return manage(request, context, true); }
export async function DELETE(request: Request, context: Context) { return manage(request, context, false); }
