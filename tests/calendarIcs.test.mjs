import assert from "node:assert/strict";
import test from "node:test";
import { buildFilteredCalendar, calendarFeedIdentity } from "../lib/calendarIcs.ts";
import { parseDiscoveryFilters } from "../lib/calendarFilterContract.ts";
import { filterEvents } from "../lib/eventFilters.ts";
import { buildScheduleCalendarExport } from "../lib/scheduleCalendarExport.ts";

const today = new Date("2026-12-12T12:00:00Z");
const base = { id: "rec00000000000001", title: "Capital & Markets, Boston", startDate: "2026-12-20", endDate: "2026-12-21", city: "Boston", state: "MA", country: "US", region: "Northeast", venue: "Harbor Center", website: "https://example.com/event", organizer: "ACME, Inc.", conferenceType: "Investor Conference", industry: "Energy", investmentFocus: "Growth", targetAudience: "Investors", companyParticipants: "Public Companies", eventFeatures: "Networking", accessModel: "Open", marketCap: "Small", format: "In Person" };
const other = { ...base, id: "rec00000000000002", title: "Second Event", city: "Chicago", state: "IL", industry: "Biotechnology" };

function feed(events, search = "") {
  const query = parseDiscoveryFilters(new URLSearchParams(search), true);
  const selected = filterEvents(events, query, today);
  return { selected, content: buildFilteredCalendar(selected, query, "Test Feed", today) };
}

function unfold(content) { return content.replace(/\r\n /g, ""); }
function uids(content) { return [...unfold(content).matchAll(/^UID:([^\r\n]+)$/gm)].map((match) => match[1]); }

test("ICS event IDs match the full page-filter result, not pagination", () => {
  for (const search of ["", "city=Boston%2C+MA", "industry=Biotechnology", "industry=Biotechnology&state=MA&filterMode=or", "dateRange=next30", "q=Capital+%26+Markets"]) {
    const { selected, content } = feed([base, other], search);
    assert.deepEqual(uids(content), selected.map((event) => `${event.id}@capitalconferencedatabase.com`));
    assert.match(content, /^BEGIN:VCALENDAR\r\nVERSION:2.0/);
    assert.match(content, /END:VCALENDAR\r\n$/);
  }
});

test("Schedule, List and Filtered View identify the same event by record ID alone", () => {
  for (const event of [base, { ...base, title: "New", organizer: "Changed", startDate: "2026-12-22", endDate: "2026-12-23" }]) {
    const expected = [`${base.id}@capitalconferencedatabase.com`];
    assert.deepEqual(uids(feed([event]).content), expected);
    for (const kind of ["My Schedule", "List"]) {
      assert.deepEqual(uids(buildScheduleCalendarExport([event], kind, today, kind).content), expected);
    }
  }
});

test("changed event data keeps UID; removed and unapproved events disappear", () => {
  const first = feed([base]).content;
  const changed = feed([{ ...base, title: "Updated Event", startDate: "2026-12-25", endDate: "2026-12-25" }]).content;
  assert.deepEqual(uids(first), uids(changed));
  assert.match(changed, /DTSTART;VALUE=DATE:20261225/);
  assert.match(changed, /SUMMARY:Updated Event/);
  assert.deepEqual(uids(feed([]).content), []);
});

test("identity is stable across names, order and legacy aliases", () => {
  const a = parseDiscoveryFilters(new URLSearchParams("industry=Energy&city=Boston%2C+MA&name=First"), true);
  const b = parseDiscoveryFilters(new URLSearchParams("city=Boston%2C+MA&sectorTheme=Energy&name=Second"), true);
  assert.equal(calendarFeedIdentity(a), calendarFeedIdentity(b));
  assert.notEqual(calendarFeedIdentity(a), calendarFeedIdentity(parseDiscoveryFilters(new URLSearchParams("industry=Energy"), true)));
});

test("ICS date, location, escaped text and UTF-8 lines are valid", () => {
  const { content } = feed([{ ...base, title: `Café ${"é".repeat(60)}, Summit` }]);
  assert.match(content, /DTSTART;VALUE=DATE:20261220/);
  assert.match(content, /DTEND;VALUE=DATE:20261222/);
  assert.ok(unfold(content).includes(String.raw`LOCATION:Harbor Center\, Boston\, MA\, US`));
  assert.match(unfold(content), /Café/);
  for (const line of content.split("\r\n")) assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
});
