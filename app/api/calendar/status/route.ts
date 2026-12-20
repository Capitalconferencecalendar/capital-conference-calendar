import { calendarResponseHeaders } from "../../../../lib/calendarFeedServer";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

type Activity = { feed_type: string; feed_id: string; first_success_at: string | null; last_success_at: string | null; success_count: number; failure_count: number; last_outcome: string | null };

export async function GET() {
  const client = await createSupabaseServerClient();
  if (!client) return Response.json({ error: "Calendar status unavailable." }, { status: 503, headers: calendarResponseHeaders });
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return Response.json({ error: "Sign in to view calendar status." }, { status: 401, headers: calendarResponseHeaders });
  const userId = auth.user.id;
  const [subscription, views, feeds, activity] = await Promise.all([
    client.from("user_calendar_subscriptions").select("id,created_at,rotated_at,revoked_at").eq("user_id", userId).maybeSingle(),
    client.from("saved_views").select("id").eq("user_id", userId),
    client.from("calendar_feeds").select("id,feed_type,saved_view_id,list_id,source_list_id,created_at,rotated_at,revoked_at")
      .eq("user_id", userId),
    client.from("calendar_feed_activity").select("feed_type,feed_id,first_success_at,last_success_at,success_count,failure_count,last_outcome")
      .eq("user_id", userId),
  ]);
  if (subscription.error || views.error || feeds.error || activity.error) {
    return Response.json({ error: "Calendar status could not be loaded." }, { status: 503, headers: calendarResponseHeaders });
  }

  const recentDays = Math.max(1, Math.min(90, Number(process.env.CALENDAR_RECENT_ACTIVITY_DAYS) || 7));
  const recentSince = Date.now() - recentDays * 86_400_000;
  const byKey = new Map((activity.data || []).map((row: Activity) => [`${row.feed_type}:${row.feed_id}`, row]));
  const classify = (last: string | null, createdOrRotated: string) => {
    if (!last || last < createdOrRotated) return "awaiting_first_retrieval";
    return new Date(last).getTime() >= recentSince ? "recent_activity" : "no_recent_activity";
  };
  const scheduleRow = subscription.data;
  const scheduleActivity = scheduleRow ? byKey.get(`schedule:${scheduleRow.id}`) : undefined;
  const schedule = !scheduleRow ? { state: "not_configured" }
    : scheduleRow.revoked_at ? { state: "revoked", createdAt: scheduleRow.created_at, revokedAt: scheduleRow.revoked_at }
      : {
        state: classify(scheduleActivity?.last_success_at || null, scheduleRow.rotated_at),
        createdAt: scheduleRow.created_at,
        firstSuccessfulRetrieval: scheduleActivity?.first_success_at || null,
        lastSuccessfulRetrieval: scheduleActivity?.last_success_at || null,
        successfulRetrievals: scheduleActivity?.success_count || 0,
        failedRetrievals: scheduleActivity?.failure_count || 0,
      };

  const savedIds = new Set((views.data || []).map((view) => view.id));
  const setStates = new Map<string, string>();
  const stateRank: Record<string, number> = { awaiting_first_retrieval: 0, no_recent_activity: 1, recent_activity: 2 };
  const filteredFeeds = (feeds.data || []).filter((feed) => feed.feed_type === "filtered").map((feed) => {
    const metrics = byKey.get(`filtered:${feed.id}`);
    const state = feed.revoked_at ? "revoked" : classify(metrics?.last_success_at || null, feed.rotated_at);
    if (feed.saved_view_id && savedIds.has(feed.saved_view_id) && !feed.revoked_at) {
      const old = setStates.get(feed.saved_view_id);
      if (!old || stateRank[state] > stateRank[old]) setStates.set(feed.saved_view_id, state);
    }
    return {
      id: feed.id, savedViewId: feed.saved_view_id, state, createdAt: feed.created_at,
      firstSuccessfulRetrieval: metrics?.first_success_at || null,
      lastSuccessfulRetrieval: metrics?.last_success_at || null,
      successfulRetrievals: metrics?.success_count || 0,
      failedRetrievals: metrics?.failure_count || 0,
    };
  });
  const listFeeds = (feeds.data || []).filter((feed) => feed.feed_type === "list").map((feed) => {
    const metrics = byKey.get(`list:${feed.id}`);
    return {
      id: feed.id, listId: feed.list_id, sourceListId: feed.source_list_id,
      state: feed.revoked_at ? "revoked" : classify(metrics?.last_success_at || null, feed.rotated_at),
      createdAt: feed.created_at,
      firstSuccessfulRetrieval: metrics?.first_success_at || null,
      lastSuccessfulRetrieval: metrics?.last_success_at || null,
      successfulRetrievals: metrics?.success_count || 0,
      failedRetrievals: metrics?.failure_count || 0,
    };
  });
  const states = [...setStates.values()];
  return Response.json({
    recentActivityDays: recentDays,
    schedule,
    savedFilterSets: {
      total: savedIds.size,
      withConfiguredFeeds: setStates.size,
      awaitingFirstRetrieval: states.filter((state) => state === "awaiting_first_retrieval").length,
      withRecentActivity: states.filter((state) => state === "recent_activity").length,
      withNoRecentActivity: states.filter((state) => state === "no_recent_activity").length,
    },
    filteredFeeds,
    listFeeds,
  }, { headers: calendarResponseHeaders });
}
