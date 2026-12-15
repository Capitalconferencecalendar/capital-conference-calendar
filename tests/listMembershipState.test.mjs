import assert from "node:assert/strict";
import test from "node:test";
import { removeListEvents, restoreListEvents } from "../lib/supabase/listMembershipState.ts";

const lists = [
  { id: "a", eventIds: ["one", "two", "three", "four"] },
  { id: "b", eventIds: ["two", "four"] },
];

test("optimistic removal updates only the target list and its count", () => {
  const next = removeListEvents(lists, "a", ["two", "four"]);
  assert.deepEqual(next[0].eventIds, ["one", "three"]);
  assert.equal(next[0].eventIds.length, 2);
  assert.equal(next[1], lists[1]);
  assert.deepEqual(lists[0].eventIds, ["one", "two", "three", "four"]);
});

test("removing the final event retains an empty list", () => {
  const next = removeListEvents([{ id: "a", eventIds: ["one"] }], "a", ["one"]);
  assert.deepEqual(next, [{ id: "a", eventIds: [] }]);
});

test("failed removal restores original positions without undoing another removal", () => {
  const first = removeListEvents(lists, "a", ["two", "four"]);
  const second = removeListEvents(first, "a", ["three"]);
  const rolledBack = restoreListEvents(second, "a", lists[0].eventIds, ["two", "four"]);
  assert.deepEqual(rolledBack[0].eventIds, ["one", "two", "four"]);
  assert.equal(rolledBack[1], lists[1]);
});

test("rapid consecutive rollback restores only each failed operation", () => {
  const first = removeListEvents(lists, "a", ["two"]);
  const second = removeListEvents(first, "a", ["three"]);
  const firstFailed = restoreListEvents(second, "a", lists[0].eventIds, ["two"]);
  assert.deepEqual(firstFailed[0].eventIds, ["one", "two", "four"]);
  const secondFailed = restoreListEvents(firstFailed, "a", first[0].eventIds, ["three"]);
  assert.deepEqual(secondFailed[0].eventIds, lists[0].eventIds);
});
