import assert from "node:assert/strict";
import test from "node:test";
import { applyParticipation, settleParticipation } from "../lib/supabase/scheduleEntryState.ts";

const original = {
  eventId: "event-a", isSelfAttending: false, isTeamAttending: true, isSponsoring: true,
  isPresenting: false, isTakingMeetings: false, targetAudiences: ["investors"],
};
const other = { ...original, eventId: "event-b" };

test("self and team attendance support all four independent states", () => {
  for (const [self, team] of [[false, false], [true, false], [false, true], [true, true]]) {
    const next = applyParticipation([original], original.eventId, {
      ...original, isSelfAttending: self, isTeamAttending: team,
    })[0];
    assert.equal(next.isSelfAttending, self);
    assert.equal(next.isTeamAttending, team);
    assert.equal(next.isSponsoring, true);
    assert.deepEqual(next.targetAudiences, ["investors"]);
  }
});

test("optimistic planning edits change only the affected schedule row", () => {
  const draft = { ...original, isSponsoring: false, targetAudiences: ["public_companies"] };
  const result = applyParticipation([original, other], original.eventId, draft);
  assert.equal(result[0].isSponsoring, false);
  assert.deepEqual(result[0].targetAudiences, ["public_companies"]);
  assert.equal(result[1], other);
  assert.notEqual(result[0].targetAudiences, draft.targetAudiences);
});

test("a failed latest write restores the last confirmed row", () => {
  const optimistic = applyParticipation([original, other], original.eventId, { ...original, isSponsoring: false });
  assert.deepEqual(settleParticipation(optimistic, original.eventId, original, 1, 1), [original, other]);
});

test("stale success or failure cannot overwrite a newer optimistic edit", () => {
  const first = applyParticipation([original, other], original.eventId, { ...original, isSponsoring: false });
  const second = applyParticipation(first, original.eventId, { ...original, isSponsoring: false, isPresenting: true });
  assert.equal(settleParticipation(second, original.eventId, original, 1, 2), second);
  assert.equal(settleParticipation(second, original.eventId, first[0], 1, 2), second);
  assert.equal(settleParticipation(second, original.eventId, second[0], 2, 2)[0].isPresenting, true);
});
