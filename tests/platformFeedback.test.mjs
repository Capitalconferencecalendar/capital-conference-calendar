import assert from "node:assert/strict";
import test from "node:test";
import { feedbackEventId, feedbackDates, validateFeedback } from "../lib/platformFeedback.ts";

const valid = {
  category: "technical_issue",
  message: "The conference details do not load.",
  section: "discovery",
  eventId: "rec12345678901234",
  mayContact: false,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
};

test("accepts a complete feedback submission without adding account identity", () => {
  assert.deepEqual(validateFeedback({ ...valid, userId: "another-account", resolutionStatus: "resolved" }), valid);
  assert.deepEqual(validateFeedback({ ...valid, title: "Forged", website: "https://example.org" }), valid);
});

test("corrections attach one selection, never a guessed event or an Account record", () => {
  const a = valid.eventId, b = "rec22222222222222";
  const correction = "incorrect_conference_information";
  for (const page of ["discovery", "workspace", "market_intel"]) {
    assert.equal(feedbackEventId(page, correction, [a], null), a);
    assert.equal(feedbackEventId(page, correction, [b], a), b);
    assert.equal(feedbackEventId(page, correction, [a,b], a), null);
    assert.equal(feedbackEventId(page, correction, [], a), a);
    assert.equal(feedbackEventId(page, "technical_issue", [], a), a);
    assert.equal(feedbackEventId(page, "general_feedback", [a], null), null);
    assert.equal(feedbackEventId(page, "missing_conference", [a], a), null);
    assert.equal(feedbackEventId(page, correction, [], "bogus"), null);
  }
  assert.equal(feedbackEventId("account", correction, [a], a), null);
});

test("conference date ranges keep their calendar dates across year boundaries", () => {
  assert.equal(feedbackDates({startDate:"",endDate:""}), "");
  assert.equal(feedbackDates({startDate:"2027-01-02",endDate:""}), "Jan 2, 2027");
  assert.match(feedbackDates({startDate:"2026-12-31",endDate:"2027-01-02"}), /Dec 31, 2026.*Jan 2, 2027/);
});

test("requires a known section and category", () => {
  assert.equal(validateFeedback({ ...valid, category: "admin" }), null);
  assert.equal(validateFeedback({ ...valid, section: "unknown" }), null);
});

test("attributes Account feedback without a conference or client-supplied identity", () => {
  const account = { ...valid, section: "account", eventId: null };
  assert.deepEqual(validateFeedback({ ...account, userId: "another-account" }), account);
  assert.equal(validateFeedback({ ...valid, section: "account" }), null);
});

test("enforces text, event and idempotency limits", () => {
  assert.equal(validateFeedback({ ...valid, message: "short" }), null);
  assert.equal(validateFeedback({ ...valid, message: "x".repeat(4001) }), null);
  assert.equal(validateFeedback({ ...valid, eventId: "https://example.com" }), null);
  assert.equal(validateFeedback({ ...valid, requestId: "not-a-uuid" }), null);
  assert.equal(validateFeedback({ ...valid, mayContact: "yes" }), null);
  assert.equal(validateFeedback({ ...valid, eventId: null })?.eventId, null);
});
