import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

test("isolated calendar feed ownership, delivery counts and revocation", async () => {
  let status;
  if (process.env.CALENDAR_TEST_TARGET === "hosted-development") {
    createRequire(import.meta.url)("@next/env").loadEnvConfig(process.cwd());
    status = {
      API_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
      ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    };
    assert.equal(new URL(status.API_URL).hostname, "knljnlsxsejlnfrfecbe.supabase.co", "Refusing to use another hosted project");
  } else {
    status = JSON.parse(execFileSync("npx", ["--yes", "supabase", "status", "--output", "json"], { encoding: "utf8" }));
  }
  const url = new URL(status.API_URL);
  assert.ok(["localhost", "127.0.0.1", "knljnlsxsejlnfrfecbe.supabase.co"].includes(url.hostname), "Refusing to use an unapproved Supabase project");
  const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const anon = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const users = [];
  const feedIds = [];
  const makeUser = async () => {
    const email = `calendar-test-${randomBytes(8).toString("hex")}@example.invalid`;
    const password = randomBytes(24).toString("hex");
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.ifError(created.error);
    users.push(created.data.user.id);
    const client = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signedIn.error);
    return { client, id: created.data.user.id };
  };

  try {
    const a = await makeUser();
    const b = await makeUser();
    const { data: saved, error: saveError } = await a.client.from("saved_views").insert({
      user_id: a.id, name: "Calendar integration test", filters: { dateRange: "next30" }, filter_mode: "and",
    }).select("id").single();
    assert.ifError(saveError);
    const { data: otherSaved, error: otherSaveError } = await b.client.from("saved_views").insert({
      user_id: b.id, name: "Other owner test", filters: { dateRange: "all" }, filter_mode: "and",
    }).select("id").single();
    assert.ifError(otherSaveError);
    const configKey = randomBytes(32).toString("hex");
    const token = randomBytes(32).toString("hex");
    const { data: feed, error: feedError } = await a.client.from("calendar_feeds").insert({
      user_id: a.id, saved_view_id: saved.id, token, config_key: configKey,
      filters: { queryString: "dateRange=next30" }, name: "Calendar integration test",
    }).select("id,token").single();
    assert.ifError(feedError);
    feedIds.push(feed.id);
    const duplicate = await a.client.from("calendar_feeds").insert({
      user_id: a.id, saved_view_id: saved.id, token: randomBytes(32).toString("hex"),
      config_key: configKey, filters: { queryString: "dateRange=next30" },
    });
    assert.ok(duplicate.error);
    const wrongAssociation = await a.client.from("calendar_feeds").insert({
      user_id: a.id, saved_view_id: otherSaved.id, token: randomBytes(32).toString("hex"),
      config_key: randomBytes(32).toString("hex"), filters: { queryString: "" },
    });
    assert.ok(wrongAssociation.error);

    const otherRead = await b.client.from("calendar_feeds").select("id").eq("id", feed.id);
    assert.ifError(otherRead.error);
    assert.equal(otherRead.data.length, 0);
    const otherUpdate = await b.client.from("calendar_feeds").update({ revoked_at: new Date().toISOString() }).eq("id", feed.id).select("id");
    assert.ifError(otherUpdate.error);
    assert.equal(otherUpdate.data.length, 0);
    const resolved = await anon.rpc("resolve_calendar_feed", { p_token: token });
    assert.ifError(resolved.error);
    assert.equal(resolved.data[0].feed_id, feed.id);
    const invalid = await anon.rpc("resolve_calendar_feed", { p_token: randomBytes(32).toString("hex") });
    assert.ifError(invalid.error);
    assert.equal(invalid.data.length, 0);

    const provider = await a.client.from("calendar_feed_provider_initiations").insert({
      feed_type: "filtered", feed_id: feed.id, user_id: a.id, provider: "google",
    });
    assert.ifError(provider.error);
    const forgedProvider = await b.client.from("calendar_feed_provider_initiations").insert({
      feed_type: "filtered", feed_id: feed.id, user_id: b.id, provider: "google",
    });
    assert.ok(forgedProvider.error);
    const forgedDelivery = await anon.rpc("record_calendar_feed_delivery", {
      p_feed_type: "filtered", p_feed_id: feed.id, p_success: true,
      p_outcome: "200", p_event_count: 1, p_duration_ms: 1,
    });
    assert.ok(forgedDelivery.error);

    const delivery = (success, outcome) => admin.rpc("record_calendar_feed_delivery", {
      p_feed_type: "filtered", p_feed_id: feed.id, p_success: success,
      p_outcome: outcome, p_event_count: success ? 2 : 0, p_duration_ms: 12,
    });
    const results = await Promise.all([delivery(true, "200"), delivery(true, "200"), delivery(false, "503")]);
    results.forEach(({ error }) => assert.ifError(error));
    const summary = await a.client.from("calendar_feed_activity").select("first_success_at,last_success_at,success_count,failure_count,last_outcome")
      .eq("feed_type", "filtered").eq("feed_id", feed.id).single();
    assert.ifError(summary.error);
    assert.ok(summary.data.first_success_at);
    assert.ok(summary.data.last_success_at);
    assert.equal(summary.data.success_count, 2);
    assert.equal(summary.data.failure_count, 1);
    const daily = await a.client.from("calendar_feed_daily_activity").select("success_count,failure_count")
      .eq("feed_type", "filtered").eq("feed_id", feed.id).single();
    assert.ifError(daily.error);
    assert.deepEqual([daily.data.success_count, daily.data.failure_count], [2, 1]);
    const otherSummary = await b.client.from("calendar_feed_activity").select("feed_id").eq("feed_id", feed.id);
    assert.ifError(otherSummary.error);
    assert.equal(otherSummary.data.length, 0);

    const deleteActiveSet = await a.client.from("saved_views").delete().eq("id", saved.id);
    assert.ok(deleteActiveSet.error, "An active linked feed must block Saved Filter Set deletion");

    const revoked = await a.client.from("calendar_feeds").update({ revoked_at: new Date().toISOString() })
      .eq("id", feed.id).select("id").single();
    assert.ifError(revoked.error);
    const afterRevoke = await anon.rpc("resolve_calendar_feed", { p_token: token });
    assert.ifError(afterRevoke.error);
    assert.equal(afterRevoke.data.length, 0);
    const deleteRevokedSet = await a.client.from("saved_views").delete().eq("id", saved.id);
    assert.ok(deleteRevokedSet.error, "A revoked linked feed must block Saved Filter Set deletion");

    const scheduleCreated = await a.client.from("user_calendar_subscriptions")
      .insert({ user_id: a.id }).select("id,token").single();
    assert.ifError(scheduleCreated.error);
    const scheduleToken = scheduleCreated.data.token;
    const scheduleLookup = await anon.rpc("my_schedule_feed_event_ids", { p_token: scheduleToken });
    assert.ifError(scheduleLookup.error);
    assert.equal(scheduleLookup.data[0].feed_id, scheduleCreated.data.id);
    const otherSchedule = await b.client.from("user_calendar_subscriptions").select("id").eq("user_id", a.id);
    assert.ifError(otherSchedule.error);
    assert.equal(otherSchedule.data.length, 0);
    const scheduleDelivery = await admin.rpc("record_calendar_feed_delivery", {
      p_feed_type: "schedule", p_feed_id: scheduleCreated.data.id, p_success: true,
      p_outcome: "200", p_event_count: 0, p_duration_ms: 9,
    });
    assert.ifError(scheduleDelivery.error);
    const scheduleRevoke = await a.client.from("user_calendar_subscriptions")
      .update({ revoked_at: new Date().toISOString() }).eq("user_id", a.id).select("id").single();
    assert.ifError(scheduleRevoke.error);
    const oldSchedule = await anon.rpc("my_schedule_feed_event_ids", { p_token: scheduleToken });
    assert.ifError(oldSchedule.error);
    assert.equal(oldSchedule.data.length, 0);
  } finally {
    for (const id of feedIds) await admin.from("calendar_feed_provider_initiations").delete().eq("feed_id", id);
    for (const id of feedIds) await admin.from("calendar_feed_daily_activity").delete().eq("feed_id", id);
    for (const id of feedIds) await admin.from("calendar_feed_activity").delete().eq("feed_id", id);
    for (const id of feedIds) await admin.from("calendar_feeds").delete().eq("id", id);
    for (const id of users) {
      const result = await admin.auth.admin.deleteUser(id);
      assert.ifError(result.error);
    }
  }
});
