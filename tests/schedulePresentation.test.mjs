import assert from "node:assert/strict";
import test from "node:test";
import { groupScheduleRows, nextScheduledEvent, nextScheduledEventDate, overlappingScheduleEvents, scheduleDateLabel, scheduledEventRange, scheduledStartsIn30Days } from "../lib/schedulePresentation.ts";
import { eventIntelligenceRead } from "../lib/internalMarketIntelligence.ts";

const event = (id, startDate, endDate = startDate) => ({ id, title: id, startDate, endDate });

test("schedule date labels include UTC weekdays and compact ranges", () => {
  assert.equal(scheduleDateLabel("2026-11-09", "2026-11-09"), "MON · NOV 09");
  assert.equal(scheduleDateLabel("2026-11-09", "2026-11-11"), "MON–WED · NOV 09–11");
  assert.equal(scheduleDateLabel("2026-11-30", "2026-12-01"), "MON–TUE · NOV 30–DEC 01");
  assert.equal(scheduleDateLabel("2026-03-07", "2026-03-09"), "SAT–MON · MAR 07–09");
  assert.equal(scheduleDateLabel("2026-11-09", ""), "MON · NOV 09");
  assert.equal(scheduleDateLabel("2026-02-30", ""), "Date unavailable");
});

test("next scheduled event ignores past and invalid dates with stable ordering", () => {
  assert.equal(nextScheduledEventDate([
    event("past", "2026-12-09"), event("later", "2026-12-15"), event("next", "2026-12-10"), event("invalid", "2026-02-30"),
  ], "2026-12-10"), "2026-12-10");
  assert.equal(nextScheduledEventDate([event("past", "2026-12-09")], "2026-12-10"), null);
});

test("Workspace picks the same conference date as the rail and follows membership changes", () => {
  const today = "2027-01-05";
  const first = event("Alpha", today, "2027-01-08");
  const second = event("Beta", today);
  const later = event("Later", "2027-01-11");
  const schedule = [later, event("Past", "2027-01-04"), second];
  assert.equal(nextScheduledEvent(schedule, today), second);
  assert.equal(nextScheduledEvent([...schedule, first], today), first);
  assert.equal(nextScheduledEventDate([...schedule, first], today), first.startDate);
  assert.equal(nextScheduledEvent(schedule.slice(0, 2), today), later);
  assert.equal(nextScheduledEvent([], today), null);
  assert.equal(nextScheduledEvent([event("Past", "2027-01-04")], today), null);
});

test("30-day window includes today through day 29, even across the year boundary", () => {
  const schedule = [
    event("past", "2026-12-28"), event("ongoing", "2026-12-29", "2027-01-02"),
    event("today", "2026-12-30"), event("last", "2027-01-28", "2027-02-02"), event("outside", "2027-01-29"),
  ];
  assert.equal(scheduledStartsIn30Days(schedule, "2026-12-30"), 2);
  assert.equal(scheduledStartsIn30Days(schedule.slice(-1), "2026-12-30"), 0);
  assert.equal(scheduledStartsIn30Days(schedule.slice(-1), "2026-12-31"), 1);
});

test("30-day window counts distinct schedule IDs and distinguishes missing data from zero", () => {
  const today = "2028-02-01";
  const a = event("A", "2028-02-29");
  const b = event("B", "2028-02-29");
  assert.equal(scheduledStartsIn30Days([a, a, b, event("outside", "2028-03-02")], today), 2);
  assert.equal(scheduledStartsIn30Days([a], today), 1);
  assert.equal(scheduledStartsIn30Days([], today), 0);
  assert.equal(scheduledStartsIn30Days([event("missing", "")], today), null);
});

test("Workspace ranges preserve calendar dates across months and years", () => {
  const label = (start, end) => scheduledEventRange(event("event", start, end)).replace(/\s*–\s*/g, "–");
  assert.equal(label("2027-01-03", "2027-01-05"), "Jan 3–5, 2027");
  assert.equal(label("2027-01-03", ""), "Jan 3, 2027");
  assert.equal(label("2027-01-31", "2027-02-01"), "Jan 31–Feb 1, 2027");
  assert.equal(label("2026-12-31", "2027-01-01"), "Dec 31, 2026–Jan 1, 2027");
});

test("overlaps include same day and an inclusive end boundary", () => {
  const base = event("base", "2026-11-08", "2026-11-10");
  assert.deepEqual(overlappingScheduleEvents(base, [
    base, event("same", "2026-11-09"), event("boundary", "2026-11-10", "2026-11-11"),
    event("before", "2026-11-07"), event("after", "2026-11-11"),
  ]).map((item) => item.id), ["same", "boundary"]);
});

test("unknown or invalid dates do not produce overlap claims", () => {
  assert.deepEqual(overlappingScheduleEvents(event("unknown", ""), [event("a", "2026-11-08")]), []);
  assert.deepEqual(overlappingScheduleEvents(event("a", "2026-11-08"), [event("bad", "2026-02-30")]), []);
});

test("month groups are chronological and filtered-out months disappear", () => {
  const rows = [
    { id: "dec", event: event("dec", "2026-12-02") },
    { id: "nov2", event: event("nov2", "2026-11-15") },
    { id: "nov1", event: event("nov1", "2026-11-09") },
    { id: "missing" },
  ];
  assert.deepEqual(groupScheduleRows(rows).map(({ label, rows: items }) => [label, items.map(({ id }) => id)]), [
    ["November 2026", ["nov1", "nov2"]], ["December 2026", ["dec"]], ["Date unavailable", ["missing"]],
  ]);
  assert.deepEqual(groupScheduleRows(rows.filter((row) => row.id === "dec")).map(({ key }) => key), ["2026-12"]);
});

test("schedule insight is short, sourced from an intelligence profile, and does not expose raw text", () => {
  assert.equal(eventIntelligenceRead({ id: "a", title: "A", startDate: "2026-11-09", eventIntelligenceProfile: "Issuer access and institutional investor meetings; internal details remain private." }), "Available event context points to issuer engagement and investor relevance.");
  assert.equal(eventIntelligenceRead({ id: "b", title: "B", startDate: "2026-11-09", classificationEvidence: "Investor access" }), null);
  assert.equal(eventIntelligenceRead({ id: "c", title: "C", startDate: "2026-11-09", eventIntelligenceProfile: "General description", notes: "Issuer meetings" }), null);
});
