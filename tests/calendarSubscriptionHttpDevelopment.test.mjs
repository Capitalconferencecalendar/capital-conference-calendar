import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

test("Development calendar routes deliver, track, rotate, and revoke", async () => {
  assert.equal(process.env.CALENDAR_TEST_TARGET, "hosted-development", "Explicit hosted Development opt-in required");
  createRequire(import.meta.url)("@next/env").loadEnvConfig(process.cwd());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal(new URL(url).hostname, "knljnlsxsejlnfrfecbe.supabase.co", "Refusing another Supabase project");
  const origin = process.env.CALENDAR_TEST_ORIGIN || "http://localhost:3013";
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = `calendar-http-${randomBytes(8).toString("hex")}@example.invalid`;
  const password = randomBytes(24).toString("hex");
  let userId;
  let otherUserId;
  let feedId;
  try {
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.ifError(created.error);
    userId = created.data.user.id;
    let cookies = [];
    const client = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll: () => cookies,
        setAll: (updates) => {
          for (const update of updates) {
            cookies = cookies.filter((cookie) => cookie.name !== update.name);
            cookies.push({ name: update.name, value: update.value });
          }
        },
      },
    });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signedIn.error);
    const request = async (path, options = {}) => fetch(`${origin}${path}`, {
      ...options,
      headers: {
        Cookie: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; "),
        Origin: origin,
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
    const publicFeed = await request("/api/ics?dateRange=all");
    assert.equal(publicFeed.status, 200);
    const publicBody = await publicFeed.text();
    const approvedId = publicBody.match(/UID:(rec[A-Za-z0-9]{14})@/)?.[1];
    assert.ok(approvedId, "Upcoming approved Events 2.0 fixture required");
    const conferenceResponse = await request(`/api/events?scheduleDetails=1&eventId=${approvedId}`);
    assert.equal(conferenceResponse.status, 200);
    const conferenceData = await conferenceResponse.json();
    const event = conferenceData.events?.[0];
    assert.ok(event?.id && event?.title, "Approved Events 2.0 event required");

    const saved = await client.from("saved_views").insert({
      user_id: userId, name: "Temporary calendar HTTP test", filters: { dateRange: "all" }, filter_mode: "and",
    }).select("id").single();
    assert.ifError(saved.error);
    const createBody = JSON.stringify({ savedViewId: saved.data.id });
    const first = await request("/api/calendar/feeds", { method: "POST", body: createBody });
    assert.equal(first.status, 201);
    const feed = await first.json();
    feedId = feed.id;
    assert.equal(feed.reused, false);
    const second = await request("/api/calendar/feeds", { method: "POST", body: createBody });
    assert.equal(second.status, 200);
    const reused = await second.json();
    assert.equal(reused.id, feedId);
    assert.equal(reused.path, feed.path);
    assert.equal(reused.reused, true);
    const association = await client.from("calendar_feeds").select("saved_view_id").eq("id", feedId).single();
    assert.ifError(association.error);
    assert.equal(association.data.saved_view_id, saved.data.id);

    const initiate = await request("/api/calendar/feeds/initiate", {
      method: "POST", body: JSON.stringify({ feedType: "filtered", feedId, provider: "google" }),
    });
    assert.equal(initiate.status, 200);
    const providerRows = await client.from("calendar_feed_provider_initiations").select("provider")
      .eq("feed_type", "filtered").eq("feed_id", feedId);
    assert.ifError(providerRows.error);
    assert.equal(providerRows.data.filter((row) => row.provider === "google").length, 1);

    const scheduleInsert = await client.from("user_schedule").insert({ user_id: userId, event_id: event.id });
    assert.ifError(scheduleInsert.error);
    const linkResponse = await request("/api/calendar/my-schedule/link", { method: "POST" });
    assert.equal(linkResponse.status, 200);
    const scheduleLink = await linkResponse.json();
    const schedule = await request(scheduleLink.path);
    assert.equal(schedule.status, 200);
    assert.match(schedule.headers.get("content-type"), /^text\/calendar/);
    const scheduleBody = await schedule.text();
    assert.match(scheduleBody, /^BEGIN:VCALENDAR/);
    assert.ok(scheduleBody.includes(event.title));
    assert.ok(scheduleBody.includes("UID:"));
    assert.ok(!scheduleBody.includes(userId));
    assert.ok(!scheduleBody.includes(email));
    assert.ok(!scheduleBody.includes(scheduleLink.path.split("/").pop()));
    const filtered = await request(feed.path);
    assert.equal(filtered.status, 200);
    assert.match(filtered.headers.get("content-type"), /^text\/calendar/);
    const filteredBody = await filtered.text();
    assert.match(filteredBody, /^BEGIN:VCALENDAR/);
    assert.ok(filteredBody.includes(event.title));
    assert.ok(!filteredBody.includes(userId));
    assert.ok(!filteredBody.includes(email));
    assert.ok(!filteredBody.includes(feed.path.split("/").pop()));
    const invalid = await request(`/api/calendar/feeds/${"0".repeat(64)}`);
    assert.equal(invalid.status, 404);

    const activity = async (type, id) => {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const response = await client.from("calendar_feed_activity").select("first_success_at,last_success_at,success_count,failure_count")
          .eq("feed_type", type).eq("feed_id", id).maybeSingle();
        assert.ifError(response.error);
        if (response.data?.success_count) return response.data;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      assert.fail(`Missing ${type} delivery activity`);
    };
    const filteredActivity = await activity("filtered", feedId);
    assert.ok(filteredActivity.first_success_at && filteredActivity.last_success_at);
    const concurrent = await Promise.all([request(feed.path), request(feed.path), request(feed.path)]);
    for (const response of concurrent) assert.equal(response.status, 200);
    let concurrentCount = 0;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const concurrentActivity = await client.from("calendar_feed_activity")
        .select("success_count").eq("feed_type", "filtered").eq("feed_id", feedId).single();
      assert.ifError(concurrentActivity.error);
      concurrentCount = concurrentActivity.data.success_count;
      if (concurrentCount >= 4) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(concurrentCount >= 4);
    const corrupt = await admin.from("calendar_feeds").update({ filters: { queryString: "unsupportedFilter=1" } })
      .eq("id", feedId).eq("user_id", userId);
    assert.ifError(corrupt.error);
    const failedDelivery = await request(feed.path);
    assert.equal(failedDelivery.status, 503);
    const restore = await admin.from("calendar_feeds").update({ filters: { queryString: "" } })
      .eq("id", feedId).eq("user_id", userId);
    assert.ifError(restore.error);
    let failureCount = 0;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const failureActivity = await client.from("calendar_feed_activity")
        .select("failure_count").eq("feed_type", "filtered").eq("feed_id", feedId).single();
      assert.ifError(failureActivity.error);
      failureCount = failureActivity.data.failure_count;
      if (failureCount >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(failureCount >= 1);
    const scheduleRow = await client.from("user_calendar_subscriptions").select("id").eq("user_id", userId).single();
    assert.ifError(scheduleRow.error);
    await activity("schedule", scheduleRow.data.id);
    const status = await request("/api/calendar/status");
    assert.equal(status.status, 200);
    const states = await status.json();
    assert.equal(states.schedule.state, "recent_activity");
    assert.equal(states.savedFilterSets.withConfiguredFeeds, 1);
    assert.equal(states.savedFilterSets.withRecentActivity, 1);
    assert.ok(states.filteredFeeds.some((row) => row.id === feedId && row.successfulRetrievals >= 1));
    assert.ok(states.filteredFeeds.some((row) => row.id === feedId && row.failedRetrievals >= 1));
    assert.ok(!JSON.stringify(states).includes(feed.path.split("/").pop()));
    const otherEmail = `calendar-other-${randomBytes(8).toString("hex")}@example.invalid`;
    const otherPassword = randomBytes(24).toString("hex");
    const otherCreated = await admin.auth.admin.createUser({
      email: otherEmail, password: otherPassword, email_confirm: true,
    });
    assert.ifError(otherCreated.error);
    otherUserId = otherCreated.data.user.id;
    let otherCookies = [];
    const otherClient = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll: () => otherCookies,
        setAll: (updates) => {
          for (const update of updates) {
            otherCookies = otherCookies.filter((cookie) => cookie.name !== update.name);
            otherCookies.push({ name: update.name, value: update.value });
          }
        },
      },
    });
    const otherSignIn = await otherClient.auth.signInWithPassword({ email: otherEmail, password: otherPassword });
    assert.ifError(otherSignIn.error);
    const otherStatus = await fetch(`${origin}/api/calendar/status`, {
      headers: { Cookie: otherCookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ") },
    });
    assert.equal(otherStatus.status, 200);
    const otherStates = await otherStatus.json();
    assert.equal(otherStates.schedule.state, "not_configured");
    assert.equal(otherStates.savedFilterSets.withConfiguredFeeds, 0);
    assert.equal(otherStates.filteredFeeds.length, 0);

    const rotatedResponse = await request(`/api/calendar/feeds/${feedId}`, { method: "PUT" });
    assert.equal(rotatedResponse.status, 200);
    const rotated = await rotatedResponse.json();
    assert.notEqual(rotated.path, feed.path);
    assert.equal((await request(feed.path)).status, 404);
    assert.equal((await request(rotated.path)).status, 200);
    const revokedResponse = await request(`/api/calendar/feeds/${feedId}`, { method: "DELETE" });
    assert.equal(revokedResponse.status, 200);
    assert.equal((await request(rotated.path)).status, 404);
    const scheduleRotation = await request("/api/calendar/my-schedule/link", { method: "PUT" });
    assert.equal(scheduleRotation.status, 200);
    const rotatedSchedule = await scheduleRotation.json();
    assert.notEqual(rotatedSchedule.path, scheduleLink.path);
    assert.equal((await request(scheduleLink.path)).status, 404);
    assert.equal((await request(rotatedSchedule.path)).status, 200);
    const scheduleRevocation = await request("/api/calendar/my-schedule/link", { method: "DELETE" });
    assert.equal(scheduleRevocation.status, 200);
    assert.equal((await request(rotatedSchedule.path)).status, 404);
    const daily = await client.from("calendar_feed_daily_activity").select("success_count")
      .eq("feed_type", "filtered").eq("feed_id", feedId).single();
    assert.ifError(daily.error);
    assert.ok(daily.data.success_count >= 1);
    console.log("Development HTTP feed checks passed; tokens and user identifiers suppressed");
  } finally {
    if (feedId) await admin.from("calendar_feeds").delete().eq("id", feedId).eq("user_id", userId);
    if (otherUserId) {
      const removed = await admin.auth.admin.deleteUser(otherUserId);
      assert.ifError(removed.error);
    }
    if (userId) {
      const removed = await admin.auth.admin.deleteUser(userId);
      assert.ifError(removed.error);
    }
  }
});
