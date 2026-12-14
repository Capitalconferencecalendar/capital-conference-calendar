import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

test("Saved Filter Set deletion is atomic, owner-scoped, and preserves feed history", async () => {
  const hosted = process.env.CALENDAR_TEST_TARGET === "hosted-development";
  let status;
  if (hosted) {
    createRequire(import.meta.url)("@next/env").loadEnvConfig(process.cwd());
    status = { API_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
      ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
    assert.equal(new URL(status.API_URL).hostname, "knljnlsxsejlnfrfecbe.supabase.co", "Refusing another Supabase project");
  } else {
    assert.ok(!process.env.CALENDAR_TEST_TARGET, "Unsupported test target");
    const cli = process.env.SUPABASE_CLI_BIN;
    status = JSON.parse(execFileSync(cli || "npx", cli
      ? ["status", "--output", "json"]
      : ["--yes", "supabase", "status", "--output", "json"], { encoding: "utf8" }));
    assert.ok(["localhost", "127.0.0.1"].includes(new URL(status.API_URL).hostname));
  }
  const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const anon = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const users = [];
  const feeds = [];
  const makeUser = async () => {
    const email = `calendar-delete-${randomBytes(8).toString("hex")}@example.invalid`;
    const password = randomBytes(24).toString("hex");
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.ifError(created.error);
    users.push(created.data.user.id);
    const client = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ifError(signedIn.error);
    return { client, id: created.data.user.id };
  };
  const makeView = async (owner) => {
    const result = await owner.client.from("saved_views").insert({
      user_id: owner.id, name: "Temporary filter set", filters: { dateRange: "next30" }, filter_mode: "and",
    }).select("id").single();
    assert.ifError(result.error);
    return result.data.id;
  };
  const makeFeed = async (owner, viewId, revoked = false) => {
    const token = randomBytes(32).toString("hex");
    const result = await owner.client.from("calendar_feeds").insert({
      user_id: owner.id, saved_view_id: viewId, token, config_key: randomBytes(32).toString("hex"),
      filters: { queryString: "dateRange=next30" },
      ...(revoked ? { revoked_at: new Date().toISOString() } : {}),
    }).select("id").single();
    assert.ifError(result.error);
    feeds.push(result.data.id);
    return { id: result.data.id, token };
  };
  const remove = (owner, viewId, revokeActive = false) => owner.client.rpc("delete_saved_view_with_calendar_feeds", {
    p_view_id: viewId, p_revoke_active: revokeActive,
  });

  try {
    const a = await makeUser();
    const b = await makeUser();
    const emptyId = await makeView(a);
    const emptyResult = await remove(a, emptyId);
    assert.ifError(emptyResult.error);
    assert.equal(emptyResult.data, true);

    const activeId = await makeView(a);
    const first = await makeFeed(a, activeId);
    const second = await makeFeed(a, activeId);
    if (hosted) {
      const response = await fetch(`${process.env.CALENDAR_TEST_ORIGIN || "http://localhost:3013"}/api/calendar/feeds/${first.token}`);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /^BEGIN:VCALENDAR/);
    }
    const renamed = await a.client.from("saved_views").update({ name: "Renamed filter set" })
      .eq("id", activeId).select("id").single();
    assert.ifError(renamed.error);
    const linked = await a.client.from("calendar_feeds").select("saved_view_id,revoked_at")
      .eq("saved_view_id", activeId);
    assert.ifError(linked.error);
    assert.equal(linked.data.length, 2);
    assert.ok(linked.data.every((row) => row.saved_view_id === activeId && !row.revoked_at));
    const otherOwner = await remove(b, activeId, true);
    assert.ifError(otherOwner.error);
    assert.equal(otherOwner.data, false);
    const unconfirmed = await remove(a, activeId);
    assert.equal(unconfirmed.error?.code, "P0001");
    const nullConfirmation = await remove(a, activeId, null);
    assert.equal(nullConfirmation.error?.code, "P0001");
    const stillPresent = await a.client.from("saved_views").select("id").eq("id", activeId).single();
    assert.ifError(stillPresent.error);
    const telemetry = await admin.rpc("record_calendar_feed_delivery", {
      p_feed_type: "filtered", p_feed_id: first.id, p_success: true,
      p_outcome: "200", p_event_count: 1, p_duration_ms: 10,
    });
    assert.ifError(telemetry.error);
    const confirmed = await remove(a, activeId, true);
    assert.ifError(confirmed.error);
    assert.equal(confirmed.data, true);
    const afterDelete = await a.client.from("calendar_feeds").select("id,saved_view_id,revoked_at")
      .in("id", [first.id, second.id]);
    assert.ifError(afterDelete.error);
    assert.equal(afterDelete.data.length, 2);
    assert.ok(afterDelete.data.every((row) => !row.saved_view_id && row.revoked_at));
    for (const feed of [first, second]) {
      const resolved = await anon.rpc("resolve_calendar_feed", { p_token: feed.token });
      assert.ifError(resolved.error);
      assert.equal(resolved.data.length, 0);
      if (hosted) {
        const response = await fetch(`${process.env.CALENDAR_TEST_ORIGIN || "http://localhost:3013"}/api/calendar/feeds/${feed.token}`);
        assert.equal(response.status, 404);
      }
    }
    const history = await a.client.from("calendar_feed_activity").select("success_count")
      .eq("feed_type", "filtered").eq("feed_id", first.id).single();
    assert.ifError(history.error);
    assert.equal(history.data.success_count, hosted ? 2 : 1);

    const revokedId = await makeView(a);
    const revokedFeed = await makeFeed(a, revokedId);
    const revoke = await a.client.from("calendar_feeds").update({ revoked_at: new Date().toISOString() })
      .eq("id", revokedFeed.id).select("id").single();
    assert.ifError(revoke.error);
    const setAfterRevoke = await a.client.from("saved_views").select("id").eq("id", revokedId).single();
    assert.ifError(setAfterRevoke.error);
    const revokedDelete = await remove(a, revokedId);
    assert.ifError(revokedDelete.error);
    assert.equal(revokedDelete.data, true);
    const detached = await a.client.from("calendar_feeds").select("saved_view_id,revoked_at")
      .eq("id", revokedFeed.id).single();
    assert.ifError(detached.error);
    assert.equal(detached.data.saved_view_id, null);
    assert.ok(detached.data.revoked_at);
  } finally {
    for (const id of feeds) await admin.from("calendar_feed_activity").delete().eq("feed_id", id);
    for (const id of feeds) await admin.from("calendar_feeds").delete().eq("id", id);
    for (const id of users) {
      const result = await admin.auth.admin.deleteUser(id);
      assert.ifError(result.error);
    }
  }
});
