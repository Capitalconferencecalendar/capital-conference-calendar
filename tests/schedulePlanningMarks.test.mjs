import assert from "node:assert/strict";
import test from "node:test";
import { audienceMarks, participationMarks, selectedAudienceMarks, selectedParticipationMarks } from "../lib/schedulePlanningMarks.ts";

const complete = {
  isSelfAttending: true, isTeamAttending: true, isSponsoring: true,
  isPresenting: true, isTakingMeetings: true,
  targetAudiences: ["service_providers", "investors", "private_companies", "public_companies"],
};

test("compact planning marks show every selected value in canonical order", () => {
  assert.deepEqual(selectedParticipationMarks(complete).map(({ key }) => key), [
    "isSelfAttending", "isTeamAttending", "isSponsoring", "isPresenting", "isTakingMeetings",
  ]);
  assert.deepEqual(selectedAudienceMarks(complete).map(({ abbreviation }) => abbreviation), ["PU", "PR", "IN", "SP"]);
  assert.equal(participationMarks.length, 5);
  assert.equal(audienceMarks.length, 4);
});

test("empty and partial selections remain independent", () => {
  assert.deepEqual(selectedParticipationMarks(undefined), []);
  assert.deepEqual(selectedAudienceMarks(undefined), []);
  assert.deepEqual(selectedParticipationMarks({ ...complete, isSelfAttending: false, isSponsoring: false }).map(({ key }) => key), [
    "isTeamAttending", "isPresenting", "isTakingMeetings",
  ]);
  assert.deepEqual(selectedAudienceMarks({ ...complete, targetAudiences: ["investors", "public_companies"] }).map(({ abbreviation }) => abbreviation), ["PU", "IN"]);
});
