import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { feedbackMailConfig, composeFeedback, deliverFeedback } from "../lib/feedbackDelivery.ts";

const env = {
  NEXT_PUBLIC_CALENDAR_ORIGIN: "https://ccc-development.vercel.app",
  NEXT_PUBLIC_SUPABASE_URL: "https://knljnlsxsejlnfrfecbe.supabase.co",
  CCC_FEEDBACK_EMAIL_API_KEY: "fixture",
  CCC_FEEDBACK_FROM: "notifications@mail.capdavate.com",
  CCC_FEEDBACK_TO: "one@example.test,two@example.test",
};
const config = feedbackMailConfig(env);
const id = "ccccc000-0000-4000-a000-000000000001";
const report = {
  id, user_id: "ccccc000-0000-4000-a000-000000000002", section: "market_intel",
  message: 'Please fix <img src="x"> & help', category: "technical_issue",
  event_id: "rec12345678901234", may_contact: false, submitted_at: new Date().toISOString(),
};
const author = { first_name: "QA", last_name: "Tester", company: "<Test>" };

test("mail requires isolated Development settings and one or two distinct recipients", () => {
  assert.equal(config.to.length, 2);
  assert.deepEqual(feedbackMailConfig({ ...env, CCC_FEEDBACK_TO: "one@example.test" }).to, ["one@example.test"]);
  for (const key of Object.keys(env)) assert.equal(feedbackMailConfig({ ...env, [key]: "" }), null);
  for (const to of ["one@example.test,two@example.test,three@example.test", "one@example.test,One@example.test", "a@b.com,\nbcc:bad@example.test"])
    assert.equal(feedbackMailConfig({ ...env, CCC_FEEDBACK_TO: to }), null);
  assert.equal(feedbackMailConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://elsewhere.example" }), null);
});

test("contact opt-in, escaped text, conference context and Development label", () => {
  const msg = composeFeedback(report, author, "owner@example.test");
  assert.equal(msg.subject, "CCC Feedback — Technical issue");
  assert.match(msg.html, /&lt;img/);
  assert.match(msg.html, /&lt;Test&gt;/);
  assert.doesNotMatch(msg.html, /<img|owner@example/);
  assert.match(msg.text, /Development test/);
  assert.match(msg.text, /rec12345678901234/);
  assert.match(msg.text, /Market Intel/);
  assert.match(msg.text, /Not permitted/);
  assert.match(composeFeedback({ ...report, may_contact: true }, author, "owner@example.test").html, /owner@example.test/);
});

test("trusted matching metadata is escaped, with no unsafe URLs or unrelated events", () => {
  const conference = { id: report.event_id, title: "Capital & Credit", organizer: "<Markets>",
    startDate: "2027-01-03", endDate: "2027-01-05", website: "https://events.example.org/foo?x=1&y=2" };
  const render = patch => composeFeedback(report, author, undefined, { ...conference, ...patch });
  const message = render({});
  assert.match(message.text, /Capital & Credit.*\n\nDates: Jan 3.*5, 2027/);
  assert.match(message.html, /&lt;Markets&gt;/);
  assert.match(message.html, /href="https:\/\/events.example.org\/foo\?x=1&amp;y=2"/);
  assert.doesNotMatch(render({ website:"javascript:alert(1)" }).html, /Official website|javascript/);
  assert.doesNotMatch(render({ id:"rec00000000000000" }).text, /Capital & Credit|Official website|Organizer/);
});

test("sensitive content and pasted addresses do not appear in either body", () => {
  for (const message of ["https://example.test/auth/confirm?token_hash=private", "password: private",
    "webcal://example.test/api/calendar/feeds/private", "Bearer private", "private@example.test",
    "verification code 123456", "api_key=private"]) {
    const msg = composeFeedback({ ...report, message }, author);
    assert.doesNotMatch(JSON.stringify(msg), /private|123456(?!7)/);
  }
});

// Exercise Supabase's real conditional PATCH construction with no external requests.
function harness(statuses, overrides = {}, change = {}) {
  const row = { feedback_id: id, attempts: 0, delivery_status: "pending_configuration",
    last_attempt_at: null, ...overrides };
  const requests = [], delays = [];
  const db = async (input, options) => {
    const url = new URL(input);
    const table = url.pathname.split("/").pop();
    if (table === "platform_feedback") return Response.json({ ...report, ...change });
    if (table === "profiles") {
      assert.equal(url.searchParams.get("user_id"), "eq." + report.user_id);
      return Response.json(author);
    }
    assert.equal(table, "platform_feedback_notification");
    assert.equal(url.searchParams.get("feedback_id"), "eq." + id);
    if (options.method === "PATCH") {
      const matches = ["delivery_status", "attempts"].every(key => url.searchParams.get(key) === "eq." + row[key]);
      if (!matches) return Response.json([]);
      Object.assign(row, JSON.parse(options.body));
    }
    return Response.json(row);
  };
  const client = createClient("https://example.test", "fixture", { global: { fetch: db },
    auth: { autoRefreshToken: false, persistSession: false } });
  const send = async (url, options) => {
    requests.push({ url, ...options });
    const status = statuses.shift();
    if (!status) throw Error("private");
    return Response.json(status === 200 ? { id: "accepted" } : { error: "private" }, { status });
  };
  return { row, requests, delays, run: (manual = false) =>
    deliverFeedback(client, id, config, manual, send, async ms => { delays.push(ms); }) };
}

test("concurrent processors send only once; sent cannot be replayed", async () => {
  const h = harness([200]);
  assert.deepEqual((await Promise.all([h.run(), h.run()])).sort(), ["sent", "skipped"]);
  assert.equal(await h.run(true), "skipped");
  assert.equal(h.requests.length, 1);
  assert.equal(h.row.delivery_status, "sent");
  assert.equal(JSON.parse(h.requests[0].body).to.length, 2);
});

test("temporary failures retry with the same key and payload", async () => {
  const h = harness([503, 429, 200]);
  assert.equal(await h.run(), "sent");
  assert.deepEqual(h.delays, [2000, 8000]);
  assert.equal(h.row.attempts, 3);
  assert.equal(new Set(h.requests.map(r => r.body)).size, 1);
  for (const r of h.requests) assert.equal(r.headers["Idempotency-Key"], "ccc-development/feedback/" + id);
});

test("bounded network failures, protected operator retry, no provider errors stored", async () => {
  const h = harness([0, 0, 0, 200]);
  assert.equal(await h.run(), "failed");
  assert.equal(h.row.last_error_code, "provider_unavailable");
  assert.equal(await h.run(), "skipped");
  assert.equal(await h.run(true), "sent");
  assert.equal(h.row.attempts, 4);
  assert.equal(h.row.last_error_code, null);
});

test("permanent failures, fresh lease, stale lease and duplicate window", async () => {
  const denied = harness([403]);
  assert.equal(await denied.run(), "failed");
  assert.equal(denied.requests.length, 1);
  assert.equal(denied.row.last_error_code, "http_403");
  const pending = { delivery_status: "pending", attempts: 1, last_attempt_at: new Date().toISOString() };
  assert.equal(await harness([200], pending).run(true), "skipped");
  assert.equal(await harness([200], { ...pending, last_attempt_at: new Date(Date.now()-120000).toISOString() }).run(), "sent");
  const expired = harness([200], { delivery_status: "failed", attempts: 3 }, { submitted_at: "2020-01-01" });
  assert.equal(await expired.run(true), "failed");
  assert.equal(expired.requests.length, 0);
  assert.equal(expired.row.last_error_code, "requires_reconciliation");
});
