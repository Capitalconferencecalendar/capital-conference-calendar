import assert from "node:assert/strict";
import test from "node:test";
import { calendarFilterParams, parseDiscoveryFilters } from "../lib/calendarFilterContract.ts";

test("canonical criteria round-trip including every multi-select filter", () => {
  const source = new URLSearchParams("dateRange=next30&filterMode=or&q=health+care&city=Springfield%2C+IL&city=Springfield%2C+MA&industry=Life+Sciences&publicCompanySector=Biotechnology&conferenceType=Investor+Conference&issuerParticipation=Public+Companies&targetAudience=Investors&companyParticipants=Private+Companies&eventFeatures=Networking&accessModel=Open&marketCap=Small&organizer=ACME%2C+Inc.&investmentFocus=Growth&country=United+States&region=Midwest&state=Illinois");
  const criteria = parseDiscoveryFilters(source, true);
  const again = parseDiscoveryFilters(calendarFilterParams(criteria), true);
  assert.deepEqual(again, criteria);
  assert.deepEqual(criteria.cities, ["Springfield, IL", "Springfield, MA"]);
  assert.deepEqual(criteria.publicCompanySectors, ["Biotechnology"]);
});

test("legacy aliases normalize without losing multi-value meaning", () => {
  const legacy = new URLSearchParams("sectorTheme=Energy&marketFocus=Value&from=2026-12-01&to=2026-12-31");
  assert.deepEqual(parseDiscoveryFilters(legacy, true), {
    q: "", dateRange: "all", fromDate: "2026-12-01", toDate: "2026-12-31", filterMode: "and",
    sectorThemes: ["Energy"], marketFocus: ["Value"],
  });
  assert.throws(() => parseDiscoveryFilters(new URLSearchParams("category=Investor"), true), /Unsupported calendar filter/);
});

test("unsupported filters and invalid dates fail explicitly", () => {
  assert.throws(() => parseDiscoveryFilters(new URLSearchParams("unknown=x"), true), /Unsupported/);
  assert.throws(() => parseDiscoveryFilters(new URLSearchParams("from=2026-02-30"), true), /Invalid calendar date/);
  assert.throws(() => parseDiscoveryFilters(new URLSearchParams("dateRange=next7"), true), /Invalid date range/);
});

test("normalized identity input ignores ordering and feed names", () => {
  const a = parseDiscoveryFilters(new URLSearchParams("city=Boston%2C+MA&city=Chicago%2C+IL&name=A&feedKey=old"), true);
  const b = parseDiscoveryFilters(new URLSearchParams("city=Chicago%2C+IL&city=Boston%2C+MA&name=B"), true);
  assert.equal(calendarFilterParams(a).toString(), calendarFilterParams(b).toString());
});
