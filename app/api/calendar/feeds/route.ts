import { randomBytes } from "node:crypto";
import { calendarConfigKey, calendarResponseHeaders, listCalendarConfigKey, sameCalendarOrigin } from "../../../../lib/calendarFeedServer";
import { calendarFilterParams, parseDiscoveryFilters, savedCalendarParams } from "../../../../lib/calendarFilterContract";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

const errorResponse = (message: string, status: number) => Response.json({ error: message }, { status, headers: calendarResponseHeaders });

export async function POST(request: Request) {
  if (!sameCalendarOrigin(request)) return errorResponse("Invalid request origin.", 403);
  const client = await createSupabaseServerClient();
  if (!client) return errorResponse("Calendar feeds are unavailable.", 503);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return errorResponse("Sign in to create a calendar feed.", 401);

  let body: { queryString?: unknown; savedViewId?: unknown; listId?: unknown };
  try { body = await request.json(); } catch { return errorResponse("Invalid calendar request.", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("Invalid calendar request.", 400);
  if (body.listId !== undefined) {
    if (body.savedViewId !== undefined || body.queryString !== undefined ||
      typeof body.listId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.listId)) {
      return errorResponse("Invalid List calendar request.", 400);
    }
    const { data: list, error: listError } = await client.from("lists")
      .select("id,name").eq("id", body.listId).eq("user_id", auth.user.id).maybeSingle();
    if (listError || !list) return errorResponse("List not found.", 404);
    const configKey = listCalendarConfigKey(auth.user.id, list.id);
    const existing = await client.from("calendar_feeds").select("id,token")
      .eq("user_id", auth.user.id).eq("feed_type", "list")
      .eq("config_key", configKey).is("revoked_at", null).maybeSingle();
    if (existing.error) return errorResponse("List calendar could not be loaded.", 503);
    if (existing.data) return Response.json({ id: existing.data.id, path: `/api/calendar/lists/${existing.data.token}`, reused: true }, { headers: calendarResponseHeaders });
    const token = randomBytes(32).toString("hex");
    const { data, error } = await client.from("calendar_feeds").insert({
      user_id: auth.user.id, list_id: list.id, source_list_id: list.id, feed_type: "list", token,
      config_key: configKey, name: list.name, filters: {},
    }).select("id,token").single();
    if (error || !data) {
      if (error?.code === "23505") {
        const retry = await client.from("calendar_feeds").select("id,token")
          .eq("user_id", auth.user.id).eq("feed_type", "list")
          .eq("config_key", configKey).is("revoked_at", null).maybeSingle();
        if (retry.data) return Response.json({ id: retry.data.id, path: `/api/calendar/lists/${retry.data.token}`, reused: true }, { headers: calendarResponseHeaders });
      }
      return errorResponse("List calendar could not be created.", 503);
    }
    return Response.json({ id: data.id, path: `/api/calendar/lists/${data.token}`, reused: false }, { status: 201, headers: calendarResponseHeaders });
  }
  const savedViewId = typeof body.savedViewId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.savedViewId) ? body.savedViewId.toLowerCase() : null;
  if (body.savedViewId !== undefined && !savedViewId) return errorResponse("Invalid Saved Filter Set.", 400);

  let queryString = typeof body.queryString === "string" ? body.queryString : "";
  let savedName = "";
  if (queryString.length > 4096) return errorResponse("Calendar filters are too long.", 400);
  if (savedViewId) {
    const { data: view, error } = await client.from("saved_views")
      .select("name,filters,filter_mode,search_query,from_date,to_date")
      .eq("id", savedViewId).eq("user_id", auth.user.id).maybeSingle();
    if (error || !view) return errorResponse("Saved Filter Set not found.", 404);
    savedName = view.name;
    try { queryString = savedCalendarParams(view).toString(); }
    catch { return errorResponse("Invalid saved filters.", 400); }
  }

  let canonical: string;
  try { canonical = calendarFilterParams(parseDiscoveryFilters(new URLSearchParams(queryString), true)).toString(); }
  catch { return errorResponse("Invalid calendar filters.", 400); }
  const configKey = calendarConfigKey(auth.user.id, savedViewId, canonical);
  const lookup = () => {
    const active = client.from("calendar_feeds").select("id,token")
      .eq("user_id", auth.user.id).eq("feed_type", "filtered").is("revoked_at", null);
    return (savedViewId ? active.eq("saved_view_id", savedViewId)
      : active.is("saved_view_id", null).eq("config_key", configKey)).maybeSingle();
  };
  const existing = await lookup();
  if (existing.error) return errorResponse("Calendar feed could not be loaded.", 503);
  if (existing.data) return Response.json({ id: existing.data.id, path: `/api/calendar/feeds/${existing.data.token}`, reused: true }, { headers: calendarResponseHeaders });

  const name = savedName || new URLSearchParams(queryString).get("name")?.trim().slice(0, 120) || "Capital Conference Calendar";
  const token = randomBytes(32).toString("hex");
  const { data, error } = await client.from("calendar_feeds").insert({
    user_id: auth.user.id, saved_view_id: savedViewId, token,
    config_key: configKey, name, filters: savedViewId ? { savedViewId } : { savedViewId: null, queryString: canonical },
  }).select("id,token").single();
  if (error || !data) {
    if (error?.code === "23505") {
      const retry = await lookup();
      if (retry.data) return Response.json({ id: retry.data.id, path: `/api/calendar/feeds/${retry.data.token}`, reused: true }, { headers: calendarResponseHeaders });
    }
    return errorResponse("Calendar feed could not be created.", 503);
  }
  return Response.json({ id: data.id, path: `/api/calendar/feeds/${data.token}`, reused: false }, { status: 201, headers: calendarResponseHeaders });
}
