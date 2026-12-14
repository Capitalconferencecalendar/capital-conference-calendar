import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

test("Development ICS delivery survives unavailable telemetry", async () => {
  assert.equal(process.env.CALENDAR_TEST_TARGET, "hosted-development");
  createRequire(import.meta.url)("@next/env").loadEnvConfig(process.cwd());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal(new URL(url).hostname, "knljnlsxsejlnfrfecbe.supabase.co");
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let userId;
  let feedId;
  try {
    const created = await admin.auth.admin.createUser({
      email: `calendar-failure-${randomBytes(8).toString("hex")}@example.invalid`,
      password: randomBytes(24).toString("hex"), email_confirm: true,
    });
    assert.ifError(created.error);
    userId = created.data.user.id;
    const token = randomBytes(32).toString("hex");
    const feed = await admin.from("calendar_feeds").insert({
      user_id: userId, token, config_key: randomBytes(32).toString("hex"),
      filters: { queryString: "" },
    }).select("id").single();
    assert.ifError(feed.error);
    feedId = feed.data.id;
    const response = await fetch(`http://localhost:3014/api/calendar/feeds/${token}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^text\/calendar/);
    assert.match(await response.text(), /^BEGIN:VCALENDAR/);
    const activity = await admin.from("calendar_feed_activity").select("feed_id").eq("feed_id", feedId);
    assert.ifError(activity.error);
    assert.equal(activity.data.length, 0);
  } finally {
    if (feedId) await admin.from("calendar_feeds").delete().eq("id", feedId);
    if (userId) {
      const removed = await admin.auth.admin.deleteUser(userId);
      assert.ifError(removed.error);
    }
  }
});
