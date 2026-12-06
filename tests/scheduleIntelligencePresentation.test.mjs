import assert from "node:assert/strict";
import test from "node:test";
import { scheduleIntelligenceDetails, scheduleIntelligenceGroups, scheduleOverlapTimeline } from "../lib/scheduleIntelligencePresentation.ts";

test("schedule intelligence groups only source-backed classifications by meaning", () => {
  const groups = scheduleIntelligenceGroups({
    conferenceType: "Sell-Side / Corporate Access, Professional / Association Conference",
    investmentFocus: "Public Markets, Public Equities",
    industry: "Healthcare, Multi-Sector / Generalist",
    eventFeatures: "Panels / Education, Networking / Receptions, 1x1 Meetings",
    targetAudience: "Institutional Investors / Asset Managers, Public Companies",
    companyParticipants: "Mixed Participation",
    accessModel: "Invitation Only, Unknown",
  });
  assert.deepEqual(groups.character, ["Sell-Side / Corporate Access", "Professional / Association Conference", "Public Markets"]);
  assert.deepEqual(groups.signals, ["Panels / Education", "Networking / Receptions", "1x1 Meetings"]);
  assert.deepEqual(groups.audienceAccess, ["Institutional Investors / Asset Managers", "Public Companies", "Mixed Participation", "Invitation Only"]);
});

test("schedule intelligence does not repeat classifications across groups", () => {
  const groups = scheduleIntelligenceGroups({
    conferenceType: "Issuer Access Conference",
    eventFeatures: "Issuer Access Conference, Panels / Education, Panels/Education",
    targetAudience: "Panels / Education, Investors",
    companyParticipants: "Investors, Public Companies",
    accessModel: "Public Companies",
  });
  assert.deepEqual(groups.character, ["Issuer Access Conference"]);
  assert.deepEqual(groups.signals, ["Panels / Education"]);
  assert.deepEqual(groups.audienceAccess, ["Investors", "Public Companies"]);
});

test("sparse records omit empty intelligence groups", () => {
  assert.deepEqual(scheduleIntelligenceGroups({ conferenceType: "Professional / Association Conference" }), {
    character: ["Professional / Association Conference"], signals: [], audienceAccess: [],
  });
  assert.deepEqual(scheduleIntelligenceGroups({}), { character: [], signals: [], audienceAccess: [] });
});

test("conference brief uses Events 2.0 fields and keeps audience and access source-backed", () => {
  const details = scheduleIntelligenceDetails({
    conferenceType: "Investment Conference",
    industry: "Multi-Sector / Generalist",
    investmentFocus: "Public Equities",
    eventFeatures: "Company Presentations, Panels / Education, 1x1 Meetings",
    targetAudience: "Investors",
    companyParticipants: "Public Company Executives",
    accessModel: "Invitation Only",
    cccInsight: "Available event context points to investor relevance and structured access.",
  });
  assert.deepEqual(details.audience, [
    { label: "Event Audience", values: ["Investors"] },
    { label: "Company Participants", values: ["Public Company Executives"] },
  ]);
  assert.deepEqual(details.access, ["Invitation Only"]);
  assert.match(details.insight, /A public equities conference for investors/);
  assert.match(details.insight, /company presentations/);
  assert.match(details.insight, /educational panels/);
  assert.match(details.insight, /Listed company participants include public company executives/);
  assert.doesNotMatch(details.insight, /Available event context/);
  assert.doesNotMatch(details.insight, /classified as/);
});

test("expanded intelligence preserves specific source insight and omits unsupported fields", () => {
  const details = scheduleIntelligenceDetails({ conferenceType: "Professional / Association Conference", cccInsight: "Source-backed event overview." });
  assert.equal(details.insight, "Source-backed event overview.");
  assert.deepEqual(details.audience, [{ label: "Event Audience", values: [] }]);
  assert.deepEqual(details.access, []);
  assert.equal(scheduleIntelligenceDetails({}).insight, null);
});

test("topic-style conference types do not become misleading prose or audience claims", () => {
  const details = scheduleIntelligenceDetails({
    conferenceType: "Investment Ideas / Strategy",
    investmentFocus: "Multi-Asset",
    companyParticipants: "Public Company Executives",
    eventFeatures: "Company Presentations",
  });
  assert.equal(details.insight, "A multi-asset conference, featuring company presentations. Listed company participants include public company executives.");
  assert.deepEqual(details.audience, [
    { label: "Event Audience", values: [] },
    { label: "Company Participants", values: ["Public Company Executives"] },
  ]);
});

test("feature taxonomy reads naturally without losing source distinctions", () => {
  const details = scheduleIntelligenceDetails({
    industry: "Multi-Sector / Generalist",
    eventFeatures: "Panels / Education, Networking / Receptions",
    targetAudience: "Institutional Investors / Asset Managers",
  });
  assert.match(details.insight, /educational panels, plus networking and receptions/);
  assert.match(details.insight, /^A multi-sector conference for institutional investors and asset managers/);
  assert.doesNotMatch(details.insight, /company participants/);
});

test("overlap timeline uses inclusive UTC dates across months and single-day rows", () => {
  const current = { id: "a", title: "Current", startDate: "2026-11-30", endDate: "2026-12-02", city: "New York" };
  const overlap = { id: "b", title: "Overlap", startDate: "2026-12-01", endDate: "2026-12-01", city: "Boston" };
  const timeline = scheduleOverlapTimeline(current, [overlap]);
  assert.deepEqual(timeline.days, ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(timeline.rows.map(({ offset, span }) => ({ offset, span })), [{ offset: 0, span: 3 }, { offset: 1, span: 1 }]);
  assert.equal(scheduleOverlapTimeline({ ...current, startDate: "2026-02-30" }, []), null);
});
