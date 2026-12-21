import assert from "node:assert/strict";
import test from "node:test";
import { activityFilterCategory, validateWebsiteActivity } from "../lib/websiteActivity.ts";

test("accepts only the approved activity contract", () => {
  assert.deepEqual(validateWebsiteActivity({ action: "schedule_add", eventId: "rec12345678901234" }),
    { action: "schedule_add", eventId: "rec12345678901234" });
  assert.equal(validateWebsiteActivity({ action: "schedule_add" }), null);
  assert.equal(validateWebsiteActivity({ action: "filter_used", category: "location" })?.category, "location");
  assert.equal(validateWebsiteActivity({ action: "filter_used", category: "secret" }), null);
});

test("rejects account spoofing, raw searches, tokens, and unbounded metadata", () => {
  for (const payload of [
    { action: "visit_discovery", userId: "another-account" },
    { action: "search_used", query: "private search" },
    { action: "visit_workspace", token: "secret" },
    { action: "list_create", listId: "invalid" },
    { action: "official_link_open", eventId: "https://example.org" },
  ]) assert.equal(validateWebsiteActivity(payload), null);
});

test("filter categories omit actual values", () => {
  assert.equal(activityFilterCategory({ dateRange: "all", cities: ["Chicago"] }), "location");
  assert.equal(activityFilterCategory({ dateRange: "next30", cities: ["Chicago"] }), "multiple");
  assert.equal(activityFilterCategory({ dateRange: "all", cities: [] }), "reset");
});
