import assert from "node:assert/strict";
import test from "node:test";
import { scheduleIntelligenceGroups } from "../lib/scheduleIntelligencePresentation.ts";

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
