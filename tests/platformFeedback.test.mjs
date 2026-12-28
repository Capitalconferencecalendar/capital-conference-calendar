import assert from "node:assert/strict";
import test from "node:test";
import { validateFeedback } from "../lib/platformFeedback.ts";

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
