import assert from "node:assert/strict";
import test from "node:test";
import { buildScheduleCalendarExport } from "../lib/scheduleCalendarExport.ts";

const event = (id, startDate, endDate = startDate) => ({
  id, title: `Conference ${id}`, startDate, endDate, venue: "Main Hall", city: "New York",
  state: "NY", country: "USA", organizer: "Organizer", conferenceType: "Investor Conference",
  eventFeatures: "1x1 Meetings", website: "https://example.com/event", sourcePage: "",
  cccInsight: "Source-backed insight.",
});

test("multi-event schedule export deduplicates IDs and uses inclusive all-day dates", () => {
  const { content, eventCount } = buildScheduleCalendarExport([
    event("a", "2026-11-09", "2026-11-10"), event("a", "2026-11-09", "2026-11-10"),
    event("b", "2026-11-30", "2026-12-01"),
  ], "My Schedule", new Date("2026-11-01T00:00:00Z"));
  assert.equal(eventCount, 2);
  assert.equal((content.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.match(content, /DTSTART;VALUE=DATE:20261109\r\nDTEND;VALUE=DATE:20261111/);
  assert.match(content, /DTSTART;VALUE=DATE:20261130\r\nDTEND;VALUE=DATE:20261202/);
  assert.match(content, /LOCATION:Main Hall\\, New York\\, NY\\, USA/);
  assert.match(content, /CCC Insight: Source-backed insight/);
});

test("invalid or missing dates are excluded without inventing calendar entries", () => {
  const result = buildScheduleCalendarExport([event("bad", "2026-02-30"), event("missing", "")], "My Schedule");
  assert.equal(result.eventCount, 0);
  assert.doesNotMatch(result.content, /BEGIN:VEVENT/);
});

test("ICS text is escaped before export", () => {
  const result = buildScheduleCalendarExport([{ ...event("a", "2026-11-09"), title: "Forum, North; South" }], "My Schedule");
  assert.match(result.content, /SUMMARY:Forum\\, North\\; South/);
});

test("non-ASCII ICS lines fold within the 75-byte limit", () => {
  const result = buildScheduleCalendarExport([{ ...event("a", "2026-11-09"), title: "Montréal ".repeat(20) }], "My Schedule");
  for (const line of result.content.split("\r\n")) {
    assert.ok(Buffer.byteLength(line, "utf8") <= 75);
  }
});
