import assert from "node:assert/strict";
import test from "node:test";
import { discoveryCardTags, uniqueTrackedEventIds } from "../lib/discoveryCardHelpers.ts";

test("shared list lookup deduplicates conference IDs across lists", () => {
  const lists = [{ eventIds: ["recB", "recA"] }, { eventIds: ["recA", "recC"] }];
  assert.deepEqual(uniqueTrackedEventIds(lists), ["recA", "recB", "recC"]);
  assert.deepEqual(lists[0].eventIds, ["recB", "recA"]);
});

test("Discovery classification tags preserve labels, order and four-tag limit", () => {
  const event = {
    conferenceType: "Issuer Access Conference",
    industry: "Multi-Sector / Generalist, Financial Services",
    investmentFocus: "Public Equities, Multi-Asset",
    eventFeatures: "1x1 Meetings, Company Presentations",
  };
  assert.deepEqual(discoveryCardTags(event).map((tag) => tag.label), [
    "Issuer Access Conference", "Multi-Sector / Generalist", "Financial Services", "Public Equities",
  ]);
  assert.equal(discoveryCardTags({ ...event, industry: "Issuer Access Conference" }).filter((tag) => tag.label === "Issuer Access Conference").length, 1);
});
