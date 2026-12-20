import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScheduleCalendarExport } from "../lib/scheduleCalendarExport.ts";

const event = {
  id: "recApprovedOne",
  title: "Approved Conference",
  startDate: "2027-04-05",
  endDate: "2027-04-08",
  venue: "Convention Center",
  city: "Chicago",
  state: "IL",
  country: "United States",
  organizer: "CCC Test",
  conferenceType: "Industry Conference",
  eventFeatures: "Panels",
  website: "https://example.com/event",
  sourcePage: "",
  cccInsight: "",
};

test("List calendar keeps stable event identity across rename and membership changes", () => {
  const now = new Date("2026-12-20T00:00:00Z");
  const first = buildScheduleCalendarExport([event], "Original List", now, "List");
  const renamed = buildScheduleCalendarExport([event], "Renamed List", now, "List");
  const empty = buildScheduleCalendarExport([], "Renamed List", now, "List");

  assert.match(first.content, /PRODID:-\/\/Capital Conference Database\/\/List\/\/EN/);
  assert.match(first.content, /UID:recApprovedOne@capitalconferencedatabase\.com/);
  assert.match(renamed.content, /X-WR-CALNAME:Renamed List/);
  assert.match(renamed.content, /UID:recApprovedOne@capitalconferencedatabase\.com/);
  assert.match(first.content, /DTSTART;VALUE=DATE:20270405/);
  assert.match(first.content, /DTEND;VALUE=DATE:20270409/);
  assert.ok(first.content.includes(String.raw`LOCATION:Convention Center\, Chicago\, IL\, United States`));
  assert.equal(empty.eventCount, 0);
  assert.match(empty.content, /^BEGIN:VCALENDAR\r\n/);
  assert.match(empty.content, /END:VCALENDAR\r\n$/);
});
