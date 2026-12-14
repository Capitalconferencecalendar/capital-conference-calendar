import assert from "node:assert/strict";
import test from "node:test";
import { filterEvents } from "../lib/eventFilters.ts";
import { calendarFilterParams, parseDiscoveryFilters } from "../lib/calendarFilterContract.ts";

const today = new Date("2026-12-12T12:00:00Z");
const event = (id, fields = {}) => ({
  id, title: id, startDate: "2026-12-20", endDate: "2026-12-20", city: "Springfield", state: "IL", region: "Midwest", country: "US", organizer: "ACME, Inc.", conferenceType: "Investor Conference", industry: "Biotechnology", investmentFocus: "Growth", targetAudience: "Investors", companyParticipants: "Public Companies", eventFeatures: "Networking", accessModel: "Open", marketCap: "Small", format: "In Person", ...fields,
});
const dataset = [
  event("a"), event("b", { city: "Springfield", state: "MA", region: "Northeast", industry: "Energy", companyParticipants: "Private Companies" }),
  event("c", { city: "Boston", state: "MA", region: "Northeast", conferenceType: "Professional Conference", startDate: "2027-02-20" }),
  event("past", { startDate: "2026-12-01" }),
];

function ids(params) { return filterEvents(dataset, parseDiscoveryFilters(new URLSearchParams(params), true), today).map((row) => row.id); }

test("page and feed criteria produce the same complete IDs across filter categories", () => {
  const cases = [
    "", "country=US", "region=Midwest", "state=IL", "city=Springfield%2C+IL", "conferenceType=Investor+Conference",
    "industry=Biotechnology", "publicCompanySector=Biotechnology", "investmentFocus=Growth", "issuerParticipation=Public+Companies",
    "targetAudience=Investors", "companyParticipants=Private+Companies", "eventFeatures=Networking", "accessModel=Open", "marketCap=Small", "organizer=ACME%2C+Inc.", "q=Springfield",
    "city=Springfield%2C+IL&city=Springfield%2C+MA", "state=MA&industry=Biotechnology", "state=MA&industry=Biotechnology&filterMode=or",
    "publicCompanySector=Energy&filterMode=or", "dateRange=next30", "dateRange=next60", "fromDate=2026-12-20&toDate=2026-12-20",
    "sectorTheme=Energy&marketFocus=Growth&from=2026-12-01&to=2026-12-31",
  ];
  for (const value of cases) {
    const query = parseDiscoveryFilters(new URLSearchParams(value), true);
    const normalized = parseDiscoveryFilters(calendarFilterParams(query), true);
    assert.deepEqual(filterEvents(dataset, query, today).map((row) => row.id), filterEvents(dataset, normalized, today).map((row) => row.id), value);
  }
});

test("geographic groups and Match Any retain page semantics", () => {
  assert.deepEqual(ids("city=Springfield%2C+IL"), ["a"]);
  assert.deepEqual(ids("state=MA&city=Springfield%2C+IL"), ["a", "b", "c"]);
  assert.deepEqual(ids("state=MA&industry=Biotechnology"), ["c"]);
  assert.deepEqual(ids("publicCompanySector=Energy&filterMode=or"), ["b"]);
  assert.deepEqual(ids("state=MA&industry=Biotechnology&filterMode=or"), ["a", "b", "c"]);
});

test("date defaults, rolling ranges and fixed boundaries", () => {
  assert.deepEqual(ids(""), ["a", "b", "c"]);
  assert.deepEqual(ids("dateRange=next30"), ["a", "b"]);
  assert.deepEqual(ids("fromDate=2026-12-01&toDate=2026-12-20"), ["past", "a", "b"]);
  assert.deepEqual(filterEvents(dataset, { dateRange: "next30" }, new Date("2027-02-01T12:00:00Z")).map((row) => row.id), ["c"]);
});
