import { calendarResponseHeaders, sameCalendarOrigin } from "../../../../../lib/calendarFeedServer";
import { createSupabaseServerClient } from "../../../../../lib/supabase/server";

export async function POST(request: Request) {
  if (!sameCalendarOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers: calendarResponseHeaders });
  const client = await createSupabaseServerClient();
  if (!client) return Response.json({ error: "Calendar tracking unavailable." }, { status: 503, headers: calendarResponseHeaders });
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return Response.json({ error: "Sign in to use this feed." }, { status: 401, headers: calendarResponseHeaders });
  let body: { feedType?: unknown; feedId?: unknown; provider?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400, headers: calendarResponseHeaders }); }
  const feedType = body.feedType;
  const provider = body.provider;
  let feedId = body.feedId;
  if (feedType === "schedule") {
    const subscription = await client.from("user_calendar_subscriptions")
      .select("id").eq("user_id", auth.user.id).is("revoked_at", null).maybeSingle();
    if (subscription.error || !subscription.data) return Response.json({ error: "Schedule link unavailable." }, { status: 404, headers: calendarResponseHeaders });
    feedId = subscription.data.id;
  }
  if ((feedType !== "schedule" && feedType !== "filtered" && feedType !== "list") ||
    (provider !== "google" && provider !== "apple" && provider !== "outlook") ||
    typeof feedId !== "string" || !/^[0-9a-f-]{36}$/i.test(feedId)) {
    return Response.json({ error: "Invalid request." }, { status: 400, headers: calendarResponseHeaders });
  }
  const { error } = await client.from("calendar_feed_provider_initiations")
    .insert({ feed_type: feedType, feed_id: feedId, user_id: auth.user.id, provider });
  if (error) return Response.json({ error: "Subscription action could not be recorded." }, { status: 503, headers: calendarResponseHeaders });
  return Response.json({ initiated: true }, { headers: calendarResponseHeaders });
}
