import assert from "node:assert/strict";
import test from "node:test";
import { approvedOfficialDestination, classifyCalendarLinkRequest } from "../lib/calendarLinkTracking.ts";
import { buildFilteredCalendar } from "../lib/calendarIcs.ts";
import { buildScheduleCalendarExport } from "../lib/scheduleCalendarExport.ts";
import { parseDiscoveryFilters } from "../lib/calendarFilterContract.ts";

const event = {
  id: "rec00000000000001", title: "Test Conference", startDate: "2027-04-05", endDate: "2027-04-06",
  website: "https://example.org/conference", sourcePage: "", organizer: "Test Organizer",
  conferenceType: "Investor Conference", industry: "Healthcare", eventFeatures: "Meetings",
  city: "Chicago", state: "IL", country: "US", venue: "Convention Center", cccInsight: "",
};
const tracking = new Map([[event.id, {
  ccc: "https://ccc-development.vercel.app/api/calendar/go/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  official: "https://ccc-development.vercel.app/api/calendar/go/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
}]]);

test("official redirects accept public HTTP(S) sites but reject unsafe destinations", () => {
  assert.equal(approvedOfficialDestination("https://example.org/conference"), event.website);
  for (const value of ["javascript:alert(1)", "https://localhost/a", "http://127.0.0.1/a",
    "http://[::ffff:127.0.0.1]/a",
    "http://169.254.169.254/", "https://user:pass@example.org/a", "https://example.local/a",
    "//example.org/a", "https://example.org/\nX-Test: bad"]) {
    assert.equal(approvedOfficialDestination(value), null, value);
  }
});

test("classification treats browser navigation as likely human, not proof of identity", () => {
  const request = (agent, extras = {}, method = "GET") => new Request("https://example.org/", {
    method, headers: { "user-agent": agent, ...extras },
  });
  assert.equal(classifyCalendarLinkRequest(request("Mozilla/5.0 Safari/605.1.15", { "sec-fetch-mode": "navigate" })), "likely_human");
  assert.equal(classifyCalendarLinkRequest(request("Googlebot Safari/605.1.15")), "automated_or_unknown");
  assert.equal(classifyCalendarLinkRequest(request("Mozilla/5.0 Chrome/120", { purpose: "prefetch" })), "automated_or_unknown");
  assert.equal(classifyCalendarLinkRequest(request("Mozilla/5.0 Chrome/120", {}, "HEAD")), "automated_or_unknown");
});

test("Schedule and List feeds keep UIDs while adding both tracked destinations", () => {
  for (const kind of ["My Schedule", "List"]) {
    const original = buildScheduleCalendarExport([event], "Test", new Date("2026-12-20T00:00:00Z"), kind);
    const tracked = buildScheduleCalendarExport([event], "Test", new Date("2026-12-20T00:00:00Z"), kind, tracking);
    assert.match(tracked.content, /UID:rec00000000000001@capitalconferencedatabase\.com/);
    assert.match(tracked.content.replace(/\r\n /g, ""), /Event Link: https:\/\/ccc-development\.vercel\.app\/api\/calendar\/go\/bbbb/);
    assert.match(tracked.content.replace(/\r\n /g, ""), /View on CCC: https:\/\/ccc-development\.vercel\.app\/api\/calendar\/go\/aaaa/);
    assert.match(original.content, /Event Link: https:\/\/example\.org\/conference/);
  }
});

test("Filtered View feed tracks links while anonymous builder remains unchanged", () => {
  const query = parseDiscoveryFilters(new URLSearchParams(), true);
  const original = buildFilteredCalendar([event], query);
  const tracked = buildFilteredCalendar([event], query, "Test", new Date("2026-12-20T00:00:00Z"), tracking);
  assert.match(tracked, /UID:rec00000000000001@capitalconferencecalendar\.com/);
  assert.match(tracked.replace(/\r\n /g, ""), /View on CCC: https:\/\/ccc-development\.vercel\.app\/api\/calendar\/go\/aaaa/);
  assert.match(original, /Event Link: https:\/\/example\.org\/conference/);
  assert.doesNotMatch(original, /\/api\/calendar\/go\//);
});
